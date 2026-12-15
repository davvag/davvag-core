const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = process.env.TASK_TRACKER_TEST_ROOT || path.join(__dirname, '../davvag-core/localhost/apps/task-tracker');
const source = fs.readFileSync(path.join(root, 'components/billing-settings/script.js'), 'utf8');

function boot() {
    const calls = [];
    const popups = [];
    let confirm = true;
    const routes = {getInputData: () => ({projectId: 7}), appNavigate: () => {}};
    const services = new Proxy({}, {get: (_, name) => data => {
        const call = {name, data}; calls.push(call);
        return {then: callback => { call.success = callback; return {error: callback => {call.error = callback;}}; }};
    }});
    const component = {getComponent: () => ({services}), getShellComponent: name => name === 'soss-routes' ? routes : {open: (...args) => popups.push(args)}};
    vm.runInNewContext(source, {
        WEBDOCK: {component: () => ({register: callback => callback(component)})},
        window: {location: {hash: ''}, confirm: () => confirm},
        document: {getElementById: () => ({}), createElement: () => ({}), head: {appendChild: () => {}}},
        URLSearchParams
    });
    const state = component.vue.data;
    const methods = component.vue.methods;
    function take(name) { const call = calls.find(c => c.name === name && !c.used); assert.ok(call, 'Expected ' + name); call.used = true; return call; }
    function respond(name, result) { take(name).success({success: true, result}); }
    function loaded() {
        component.vue.onReady();
        respond('BillingOptions', {currencies: [{code:'USD',isBase:'Y'}],taskTypes:['Support','Development'],billingCycles:['daily','monthly','quarterly','yearly']});
        respond('ListProjects', [{projectId:7,name:'Example',status:'Active'},{projectId:8,name:'Other'}]);
        respond('ProjectBillingSettings', {projectId:7,customerId:5,customerName:'Billing Customer',currencyCode:'USD',billingCycle:'monthly',rates:[],revision:0});
    }
    return {component, state, methods, calls, popups, take, respond, loaded, refuseDiscard: () => {confirm = false;}};
}

test('route project loads and defaults only an unconfigured currency', () => {
    const app = boot(); app.loaded();
    assert.equal(app.state.selectedProjectId, '7');
    assert.equal(app.state.ready, true);
    assert.equal(app.state.loading, false);
    assert.equal(app.methods.isDirty(), false);
});

test('product popup maps the selected product and duplicate saves are locked', () => {
    const app = boot(); app.loaded(); app.methods.addRate();
    const rate = app.state.form.rates[0];
    app.methods.selectProduct(rate);
    assert.equal(app.popups[0][0], 'productapp-v2');
    assert.equal(app.popups[0][1], 'frmproduct-list-popup');
    app.popups[0][3]({product_id:11, product_title:'Service',product_price:999,currencycode:'LKR'}, {close:()=>{}});
    assert.equal(rate.price, '', 'Selecting a product must not silently copy a price in another currency.');
    rate.price = '120';
    assert.equal(app.methods.equivalentRate(rate), 'USD 2 / minute');
    rate.unit = 'minute';
    assert.equal(app.methods.equivalentRate(rate), 'USD 7200 / hour');
    app.methods.save(); app.methods.save();
    assert.equal(app.calls.filter(c => c.name === 'SaveProjectBillingSettings').length, 1);
    assert.equal(app.state.isBusy, true);
    const call = app.take('SaveProjectBillingSettings');
    assert.equal(call.data.rates[0].productId, 11);
    assert.equal(call.data.rates[0].unit, 'minute');
    call.success({success:true,result:{...call.data,revision:1}});
    assert.equal(app.state.isBusy, false);
    assert.equal(app.methods.isDirty(), false);
    assert.equal(app.state.info[0], 'Billing settings saved.');
});

test('invalid rows retain the form and do not call save', () => {
    const app = boot(); app.loaded(); app.methods.addRate(); app.methods.save();
    assert.ok(app.state.errors.length >= 2);
    assert.equal(app.state.isBusy, false);
    assert.equal(app.calls.filter(c => c.name === 'SaveProjectBillingSettings').length, 0);
    assert.equal(app.state.form.rates.length, 1);
});

test('save failures unlock the form and retain edits', () => {
    const app = boot(); app.loaded(); app.state.form.billingCycle = 'quarterly'; app.methods.save();
    app.take('SaveProjectBillingSettings').error({responseJSON:{result:'Changed by another user'}});
    assert.equal(app.state.isBusy, false);
    assert.equal(app.state.form.billingCycle, 'quarterly');
    assert.equal(app.state.errors[0], 'Changed by another user');
    assert.equal(app.methods.isDirty(), true);
});

test('switching projects can preserve unsaved changes', () => {
    const app = boot(); app.loaded(); app.state.form.billingCycle = 'yearly';
    app.refuseDiscard(); app.state.selectedProjectId = '8'; app.methods.selectProject();
    assert.equal(app.state.selectedProjectId, '7');
    assert.equal(app.state.form.billingCycle, 'yearly');
    assert.equal(app.calls.filter(c => c.name === 'ProjectBillingSettings').length, 1);
});

test('loading failures are visible and can be retried', () => {
    const app = boot(); app.component.vue.onReady();
    app.take('BillingOptions').error({});
    assert.equal(app.state.loading, false);
    assert.equal(app.state.loadFailed, true);
    assert.ok(app.state.errors[0]);
    app.methods.reload();
    assert.equal(app.calls.filter(c => c.name === 'BillingOptions').length, 2);
});

test('customer selection uses the requested profile popup and is saved with project billing', () => {
    const app = boot(); app.loaded(); app.methods.selectCustomer();
    assert.equal(app.popups[0][0], 'profileapp.v1');
    assert.equal(app.popups[0][1], 'frmprofile-list-popup');
    let closed = false;
    app.popups[0][3]({id:6,name:'New Billing Customer'}, {close:()=>{closed=true;}});
    assert.equal(closed,true); assert.equal(app.state.form.customerId,6); assert.equal(app.methods.isDirty(),true);
    app.methods.save(); const call = app.take('SaveProjectBillingSettings');
    assert.equal(call.data.customerId,6);
    assert.equal(call.data.customerName,undefined,'Only the server resolves the stored customer label.');
});

test('a billing customer is required before saving', () => {
    const app = boot(); app.loaded(); app.state.form.customerId=0; app.methods.save();
    assert.equal(app.state.isBusy,false);
    assert.equal(app.calls.filter(call=>call.name==='SaveProjectBillingSettings').length,0);
    assert.ok(app.state.errors.some(error=>error.includes('billing customer')));
});

test('a late profile popup response cannot change a reloaded billing form', () => {
    const app = boot(); app.loaded(); app.methods.selectCustomer(); app.methods.reload();
    app.respond('ProjectBillingSettings',{projectId:7,customerId:5,customerName:'Billing Customer',currencyCode:'USD',billingCycle:'monthly',rates:[],revision:1});
    app.popups[0][3]({id:6,name:'Stale choice'},{close:()=>{}});
    assert.equal(app.state.form.customerId,5);
});
