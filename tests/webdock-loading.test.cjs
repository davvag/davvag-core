const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function harness(mainApp = 'dock') {
    const requests = [], scripts = [], timers = [], errors = [], logs = [];
    let ready;
    const head = {
        children: [],
        appendChild(node) {
            node.parentNode = this;
            this.children.push(node);
            if (node.tagName === 'script') scripts.push(node);
        },
        removeChild(node) {
            this.children.splice(this.children.indexOf(node), 1);
            node.parentNode = null;
        }
    };
    const document = {
        currentScript: {getAttribute: () => mainApp},
        getElementsByTagName: name => name === 'head' ? [head] : [],
        getElementById: id => head.children.find(node => node.id === id),
        createElement(tagName) {
            const attrs = {};
            return {tagName, setAttribute(name, value) {attrs[name] = value;}, getAttribute: name => attrs[name]};
        }
    };
    const empty = {length: 0, each() {}, find() {return this;}};
    const $ = value => value === document ? {ready(fn) {ready = fn;}, find() {return empty;}} : empty;
    $.ajax = options => requests.push(options);
    const context = vm.createContext({
        document, $, console: {log: (...args) => logs.push(args), error: (...args) => logs.push(args)},
        setTimeout(fn, delay) {const timer = {fn, delay}; timers.push(timer); return timer;},
        clearTimeout(timer) {const index = timers.indexOf(timer); if (index >= 0) timers.splice(index, 1);},
        location: {protocol: 'http:', reload() {throw new Error('Unexpected page reload');}},
        alert() {}, confirm() {throw new Error('Unexpected reload confirmation');}
    });
    context.window = context;
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../lib/webdock.js'), 'utf8'), context);
    context.WEBDOCK.onError(error => errors.push(error));
    const clone = value => vm.runInContext('(' + JSON.stringify(value) + ')', context);
    function respond(url, value) {
        const index = requests.findIndex(request => request.url === url);
        assert.ok(index >= 0, 'Expected request: ' + url);
        const [request] = requests.splice(index, 1);
        request.success(clone(value));
    }
    function component(app, name, extra = {}, version) {
        respond(`components/${app}/${name}/object?object=desc${version ? '&v=' + version : ''}`, {
            success: true,
            result: {resources: {files: [{type: 'mainScript', location: 'script.js'}, ...extra.files || []]}, ...extra.descriptor}
        });
    }
    function execute(app, name, source) {
        const script = scripts.find(node => !node.finished && node.src.startsWith(`components/${app}/${name}/file/script.js`));
        assert.ok(script, `Expected script: ${app}/${name}`);
        executeNode(script, source || `WEBDOCK.component().register(function(exports) { exports.marker = '${app}/${name}'; });`);
    }
    function executeNode(script, source) {
        document.currentScript = script;
        if (source) vm.runInContext(source, context);
        document.currentScript = null;
        script.finished = true;
        if (script.onload) script.onload();
        flush();
    }
    function flush() {
        let timer;
        while ((timer = timers.find(timer => timer.delay === 0))) {
            timers.splice(timers.indexOf(timer), 1);
            timer.fn();
        }
    }
    return {context, manager: context.WEBDOCK.componentManager, requests, scripts, errors, timers,
        respond, component, execute, executeNode, flush, clone, boot: () => ready()};
}

function appDescriptor(h, names, onLoad = []) {
    return h.clone({components: Object.fromEntries(names.map(name => [name, {type: 'component'}])), configuration: {webdock: {onLoad}}});
}

test('overlapping app downloads register scripts on their own component and notify every caller', () => {
    const h = harness();
    const descriptor = appDescriptor(h, ['main']);
    const loaded = [];
    for (const app of ['first', 'second'])
        h.manager.getOnDemand(app, descriptor, 'main', (results, desc, instance) => {
            instance.onLoad(); loaded.push(instance.marker);
            if (app === 'first') {
                h.manager.getOnDemand('third', descriptor, 'main', (results, desc, instance) => {
                    instance.onLoad(); loaded.push(instance.marker);
                });
                h.component('third', 'main');
            }
        });
    h.component('first', 'main');
    h.component('second', 'main');
    h.execute('first', 'main');
    h.execute('second', 'main');
    h.execute('third', 'main');
    assert.deepEqual(loaded, ['first/main', 'second/main', 'third/main']);
});

test('components execute in configured order after all their dependencies finish', () => {
    const h = harness();
    const descriptor = appDescriptor(h, ['first', 'second'], ['first', 'second']);
    let complete = 0;
    h.manager.downloadComponents('app', descriptor, () => complete++);
    h.component('app', 'second');
    h.component('app', 'first', {files: [{type: 'mainView', location: 'partial.html'}]});
    h.respond('components/app/first/file/partial.html', '<p>first</p>');
    assert.match(h.scripts[0].src, /app\/first\//);
    h.execute('app', 'first');
    h.execute('app', 'second');
    assert.equal(complete, 1);
});

test('a failed main script is removed and retried instead of being cached as a working instance', () => {
    const h = harness();
    const descriptor = appDescriptor(h, ['main']);
    let failedInstance = 'pending';
    h.manager.getOnDemand('app', descriptor, 'main', (results, desc, instance) => {failedInstance = instance;});
    h.component('app', 'main');
    const failed = h.scripts[0];
    failed.finished = true;
    failed.onerror(new Error('Connection interrupted'));
    assert.equal(failedInstance, undefined);
    let retried;
    h.manager.getOnDemand('app', descriptor, 'main', (results, desc, instance) => {retried = instance;});
    h.component('app', 'main');
    h.execute('app', 'main');
    assert.equal(h.scripts.length, 2);
    retried.onLoad();
    assert.equal(retried.marker, 'app/main');
});

test('a missing view prevents script initialization and can be downloaded again', () => {
    const h = harness();
    const descriptor = appDescriptor(h, ['main']);
    let failedInstance = 'pending';
    h.manager.getOnDemand('app', descriptor, 'main', (results, desc, instance) => {failedInstance = instance;});
    h.component('app', 'main', {files: [{type: 'mainView', location: 'partial.html'}]});
    const request = h.requests.find(request => request.url.endsWith('partial.html'));
    request.error({status: 404}, 'error');
    assert.equal(failedInstance, undefined);
    assert.equal(h.scripts.length, 0);
    h.manager.getOnDemand('app', descriptor, 'main', () => {});
    assert.ok(h.requests.some(request => request.url.includes('object=desc')));
});

test('resource downloads do not overwrite the cached application descriptor', () => {
    const h = harness();
    const descriptor = appDescriptor(h, ['main']);
    h.manager.downloadAppDescriptor('app', () => {});
    h.respond('components/object/appdescriptor/app', {success: true, result: descriptor});
    h.manager.downloadResource('items', {}, 'app', 'main', () => {});
    h.respond('components/app/main/object?object=resource&resource=items', {success: true, result: ['item']});
    let cached;
    h.manager.downloadAppDescriptor('app', value => {cached = value;});
    assert.ok(cached.components && cached.components.main);
});

test('startup descriptor failures reach onError and never announce ready', () => {
    const h = harness();
    let ready = false;
    h.context.WEBDOCK.onReady(() => {ready = true;});
    h.boot();
    h.respond('components/object/appdescriptor/dock', {success: false, result: 'Unavailable'});
    assert.equal(ready, false);
    assert.equal(h.errors.length, 1);
});

test('concurrent callers for the same component share its download', () => {
    const h = harness();
    const descriptor = appDescriptor(h, ['main']);
    const instances = [];
    for (let i = 0; i < 3; i++) h.manager.getOnDemand('app', descriptor, 'main', (results, desc, instance) => instances.push(instance));
    assert.equal(h.requests.length, 1);
    h.component('app', 'main');
    h.execute('app', 'main');
    assert.equal(instances.length, 3);
    assert.ok(instances.every(instance => instance === instances[0]));
});

test('one throwing consumer does not prevent other component callers from completing', () => {
    const h = harness();
    const descriptor = appDescriptor(h, ['main']);
    let notified = false;
    h.manager.getOnDemand('app', descriptor, 'main', () => {throw new Error('Consumer failed');});
    h.manager.getOnDemand('app', descriptor, 'main', () => {notified = true;});
    h.component('app', 'main');
    h.execute('app', 'main');
    assert.equal(notified, true);
    assert.equal(h.errors.length, 1);
});

test('a stalled main script times out and releases the next app load', () => {
    const h = harness();
    const descriptor = appDescriptor(h, ['main']);
    let failedInstance = 'pending', nextInstance;
    h.manager.getOnDemand('stalled', descriptor, 'main', (results, desc, instance) => {failedInstance = instance;});
    h.component('stalled', 'main');
    h.manager.getOnDemand('next', descriptor, 'main', (results, desc, instance) => {nextInstance = instance;});
    h.component('next', 'main');
    h.timers.find(timer => timer.delay === 30000).fn();
    assert.equal(failedInstance, undefined);
    h.execute('next', 'main');
    assert.ok(nextInstance);
});

test('a timed-out script arriving late cannot modify the next component', () => {
    const h = harness();
    const descriptor = appDescriptor(h, ['main']);
    h.manager.getOnDemand('stalled', descriptor, 'main', () => {});
    h.component('stalled', 'main');
    const stalled = h.scripts[0];
    let nextInstance;
    h.manager.getOnDemand('next', descriptor, 'main', (results, desc, instance) => {nextInstance = instance;});
    h.component('next', 'main');
    h.timers.find(timer => timer.delay === 30000).fn();
    h.executeNode(stalled, 'WEBDOCK.component().lateMutation = true;');
    h.execute('next', 'main');
    assert.equal(nextInstance.lateMutation, undefined);
});

test('a script that never registers fails and remains retryable', () => {
    const h = harness();
    const descriptor = appDescriptor(h, ['main']);
    let instance = 'pending';
    h.manager.getOnDemand('app', descriptor, 'main', (results, desc, value) => {instance = value;});
    h.component('app', 'main');
    h.execute('app', 'main', '// A script error before registration still fires the browser load event.');
    assert.equal(instance, undefined);
    h.manager.getOnDemand('app', descriptor, 'main', (results, desc, value) => {instance = value;});
    h.component('app', 'main');
    h.execute('app', 'main');
    assert.ok(instance);
});

test('invalid component descriptors fail promptly instead of stranding pending callers', () => {
    const h = harness();
    const descriptor = appDescriptor(h, ['main']);
    let completed = false;
    h.manager.getOnDemand('app', descriptor, 'main', (results, desc, instance) => {
        assert.equal(instance, undefined);
        completed = true;
    });
    h.respond('components/app/main/object?object=desc', {success: true});
    assert.equal(completed, true);
});

test('descriptor requests share downloads, reject unsuccessful responses, and retry', () => {
    const h = harness();
    let failures = 0;
    for (let i = 0; i < 2; i++) h.manager.downloadAppDescriptor('app', descriptor => {
        assert.equal(descriptor, undefined);
        failures++;
    });
    assert.equal(h.requests.length, 1);
    h.respond('components/object/appdescriptor/app', {success: false, result: {message: 'Unavailable'}});
    assert.equal(failures, 2);
    let descriptor;
    h.manager.downloadAppDescriptor('app', value => {descriptor = value;});
    h.respond('components/object/appdescriptor/app', {success: true, result: {components: {main: {}}}});
    assert.ok(descriptor.components.main);
});

test('startup resource errors do not call ready and an on-demand load cannot complete shell initialization', () => {
    const h = harness();
    let ready = false;
    h.context.WEBDOCK.onReady(() => {ready = true;});
    h.boot();
    h.respond('components/object/appdescriptor/dock', {success: true, result: appDescriptor(h, ['shell'], ['shell'])});
    h.manager.downloadComponents('other', appDescriptor(h, []), () => {});
    assert.equal(ready, false);
    h.respond('components/dock/shell/object?object=desc', {success: false});
    assert.equal(ready, false);
    assert.equal(h.errors.length, 1);
});

test('new requested versions refresh descriptors and component resources', () => {
    const h = harness();
    const descriptor = appDescriptor(h, ['main']);
    for (const version of ['1', '2']) {
        h.manager.downloadAppDescriptor('app', () => {}, version);
        h.respond('components/object/appdescriptor/app?v=' + version, {success: true, result: descriptor});
        let instance;
        h.manager.getOnDemand('app', descriptor, 'main', (results, desc, value) => {instance = value;}, version);
        h.component('app', 'main', {}, version);
        h.execute('app', 'main');
        assert.ok(instance);
    }
    assert.equal(h.scripts.length, 2);
});

test('a newer version requested during a download waits for its own resources', () => {
    const h = harness();
    const descriptor = appDescriptor(h, ['main']);
    const loaded = [];
    for (const version of ['1', '2'])
        h.manager.getOnDemand('app', descriptor, 'main', (results, desc, instance) => {loaded.push([version, !!instance]);}, version);
    h.component('app', 'main', {}, '1');
    h.execute('app', 'main');
    assert.deepEqual(loaded, [['1', true]]);
    h.component('app', 'main', {}, '2');
    h.execute('app', 'main');
    assert.deepEqual(loaded, [['1', true], ['2', true]]);
});

test('a failed updated script cannot borrow the registration of an older version', () => {
    const h = harness();
    const descriptor = appDescriptor(h, ['main']);
    h.manager.getOnDemand('app', descriptor, 'main', () => {}, '1');
    h.component('app', 'main', {}, '1');
    h.execute('app', 'main');
    let instance = 'pending';
    h.manager.getOnDemand('app', descriptor, 'main', (results, desc, value) => {instance = value;}, '2');
    h.component('app', 'main', {}, '2');
    h.execute('app', 'main', '// Version 2 failed before registering.');
    assert.equal(instance, undefined);
});

test('GET transport failures retry once while POST requests are never automatically replayed', () => {
    const h = harness();
    let getFailed = false, postFailed = false;
    h.context.WEBDOCK.callRest('read').error(() => {getFailed = true;});
    const get = h.requests.shift();
    assert.equal(get.timeout, 30000);
    get.error({status: 0}, 'timeout');
    h.requests.shift().error({status: 0}, 'timeout');
    assert.equal(getFailed, true);
    h.context.WEBDOCK.callRest({url: 'write', method: 'POST'}).error(() => {postFailed = true;});
    h.requests.shift().error({status: 0}, 'timeout');
    assert.equal(postFailed, true);
    assert.equal(h.requests.length, 0);
});

test('the real CMS service descriptor and script expose working backend handlers', () => {
    const h = harness('davvag-cms-v7');
    const appRoot = path.join(__dirname, '../davvag-core/localhost/apps/davvag-cms-v7');
    const descriptor = h.clone(JSON.parse(fs.readFileSync(path.join(appRoot, 'app.json'), 'utf8')));
    const component = JSON.parse(fs.readFileSync(path.join(appRoot, 'components/cms-v7-api/component.json'), 'utf8'));
    let api;
    h.manager.getOnDemand('davvag-cms-v7', descriptor, 'cms-v7-api', (results, desc, instance) => {api = instance;}, '1.3');
    h.respond('components/davvag-cms-v7/cms-v7-api/object?object=desc&v=1.3', {success: true, result: component});
    h.execute('davvag-cms-v7', 'cms-v7-api', fs.readFileSync(path.join(appRoot, 'components/cms-v7-api/script.js'), 'utf8'));
    api.onLoad();
    let page;
    api.services.Page(h.clone({slug: 'hello world'})).then(value => {page = value;});
    h.respond('components/davvag-cms-v7/cms-v7-api/service/Page?slug=hello%20world', {success: true, result: {title: 'Loaded'}});
    assert.equal(page.result.title, 'Loaded');
});

for (const app of ['dock', 'davvag-cms-v7']) {
    test(`the actual ${app} startup descriptors, views, and main scripts load through Webdock`, () => {
        const h = harness(app);
        const appRoot = path.join(__dirname, '../davvag-core/localhost/apps', app);
        const descriptor = h.clone(JSON.parse(fs.readFileSync(path.join(appRoot, 'app.json'), 'utf8')));
        const page = fs.readFileSync(path.join(appRoot, 'pages/index.php'), 'utf8');
        // Include the page's HTML components as well as its configured shell components.
        for (const match of page.matchAll(/webdock-component="([^"]+)"/g))
            if (!descriptor.configuration.webdock.onLoad.includes(match[1])) descriptor.configuration.webdock.onLoad.push(match[1]);
        let complete = false, failure;
        h.manager.downloadComponents(app, descriptor, (loaded, error) => {complete = !!loaded; failure = error;});
        const mainScripts = new Set();
        let steps = 0;
        while (!complete && !failure && steps++ < 200) {
            if (h.requests.length) {
                const request = h.requests[0];
                const match = request.url.match(/^components\/([^/]+)\/([^/]+)\/(object\?object=desc|file\/(.*?))(?:[?&]v=.*)?$/);
                assert.ok(match, request.url);
                const component = match[2];
                const root = path.join(appRoot, descriptor.components[component].location, component);
                if (match[3].startsWith('object')) {
                    const data = JSON.parse(fs.readFileSync(path.join(root, 'component.json'), 'utf8'));
                    for (const file of data.resources?.files || [])
                        if (file.type.toLowerCase() === 'mainscript') mainScripts.add(`components/${app}/${component}/file/${file.location}`);
                    h.respond(request.url, {success: true, result: data});
                } else {
                    h.respond(request.url, fs.readFileSync(path.join(root, match[4]), 'utf8'));
                }
            } else {
                const script = h.scripts.find(script => !script.finished);
                assert.ok(script, 'Startup should not get stuck between resources');
                const url = script.src.split('?')[0];
                if (mainScripts.has(url)) {
                    const [, component, relative] = url.match(/^components\/[^/]+\/([^/]+)\/file\/(.*)$/);
                    h.executeNode(script, fs.readFileSync(path.join(appRoot, descriptor.components[component].location, component, relative), 'utf8'));
                } else {
                    // Third-party library execution is outside this loader integration test.
                    h.executeNode(script);
                }
            }
        }
        assert.equal(failure, undefined);
        assert.equal(complete, true);
        assert.deepEqual(h.errors, []);
        assert.ok(mainScripts.size > 10);
    });
}
