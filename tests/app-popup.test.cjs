const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const apps = process.env.POPUP_TEST_APP_ROOT || path.join(__dirname, '../davvag-core/localhost/apps');

function harness(shell) {
    const nodes = new Map(), calls = [], operations = [];
    function remove(node) { node.connected = false; nodes.delete(node.id); }
    function wrap(items) {
        return {length:items.length,
            append(html) { for (const match of html.matchAll(/\bid=['"]([^'"]+)['"]/g)) {
                const node = {id:match[1],connected:true,visible:false,handlers:[],text:'',remove(){remove(this);}};
                nodes.set(node.id,node);
            } return this; },
            modal(action) { for(const node of items) {
                operations.push({id:node.id,action});
                if(action==='hide'||(action==='toggle'&&node.visible)) {
                    node.visible=false;
                    const handlers=node.handlers.splice(0);
                    handlers.forEach(handler=>handler.call(node));
                } else { node.visible=true; }
            } return this; },
            on(event,handler){items.forEach(node=>node.handlers.push(handler));return this;},
            one(event,handler){return this.on(event,handler);},
            remove(){items.forEach(remove);return this;},
            html(value){items.forEach(node=>node.text=value);return this;},
            text(value){items.forEach(node=>node.text=value);return this;},
            attr(){return this;}
        };
    }
    function $(value) {
        if(value==='body')return wrap([{}]);
        // CSS selectors with a dot do not select a literal dotted id. This is
        // the distinction the old popup tests/caller-only mocks did not cover.
        if(typeof value==='string')return wrap(/^#[A-Za-z0-9_-]+$/.test(value)&&nodes.has(value.slice(1))?[nodes.get(value.slice(1))]:[]);
        return wrap(value?[value]:[]);
    }
    const loader={downloadAPP(app,component,id,loaded,error,complete,data){
        calls.push({app,component,id,loaded,error,complete,data});
        $('#'+id).html('Component rendered');
    }};
    const exported={getAppComponent(app,component,ready){ready(loader);}};
    const context={WEBDOCK:{component:()=>({register:fn=>fn(exported)})},document:{getElementById:id=>nodes.get(id),activeElement:{blur(){}}},window:{},$,console:{log(){}}};
    vm.runInNewContext(fs.readFileSync(path.join(apps,shell,'shell/app_popup/script.js'),'utf8'),context);
    return {exported,nodes,calls,operations};
}

for(const shell of ['dock','davvag-cms','davvag-cms-v7']) {
    test(shell+': dotted profile app opens a visible customer popup',()=>{
        const app=harness(shell);app.exported.open('profileapp.v1','frmprofile-list-popup',{},()=>{},'Select billing customer',true,true);
        const call=app.calls[0];assert.equal(call.app,'profileapp.v1');assert.equal(call.component,'frmprofile-list-popup');
        assert.match(call.id,/^[A-Za-z0-9_-]+$/);
        assert.equal(app.nodes.get(call.id).text,'Component rendered');
        assert.ok([...app.nodes.values()].some(node=>node.id.endsWith('_popup')&&node.visible),'The modal must be shown, not only its component downloaded.');
    });
    test(shell+': selection returns and closes the matching dialog',()=>{
        const app=harness(shell);let selected,instance;
        app.exported.open('profileapp.v1','frmprofile-list-popup',{},(value,popup)=>{selected=value;instance=popup;popup.close();},'Select customer',true,true);
        app.calls[0].complete({id:5,name:'Customer'});
        assert.equal(selected.id,5);assert.ok(!instance.id.includes('undefined'));
        assert.ok(app.operations.some(op=>op.action==='hide'));
        assert.equal(app.nodes.has(instance.id.slice(1)),false);
    });
    test(shell+': nested dialogs close independently and errors remain visible',()=>{
        const app=harness(shell);
        app.exported.open('profileapp.v1','frmInvoice',{},()=>{},'Invoice',true,true);
        const first=[...app.nodes.values()].find(node=>node.id.endsWith('_popup'));
        app.exported.open('productapp-v2','frmproduct-list-popup',{},(_,popup)=>popup.close(),'Product',true,true);
        app.calls[1].error('Unable to load products');
        assert.ok(app.nodes.get(app.calls[1].id).text.includes('Unable to load products'));
        app.calls[1].complete({itemid:11});assert.equal(first.visible,true);
    });
    test(shell+': dotted names and literal escape sequences have different dialog ids',()=>{
        const app=harness(shell);
        app.exported.open('profileapp.v1','frmInvoice',{},()=>{},'Invoice',true,true);
        app.exported.open('profileapp_2e_v1','frmInvoice',{},()=>{},'Invoice',true,true);
        assert.notEqual(app.calls[0].id,app.calls[1].id);
    });
}
