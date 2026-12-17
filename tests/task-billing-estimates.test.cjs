const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const tenant = process.env.BILLING_ESTIMATE_TEST_TENANT || path.join(__dirname, '../davvag-core/localhost');

function harness(file, input = {}, environment = {}) {
    const calls = [], popups = [], completed = [], navigations = [];
    const services = new Proxy({}, {get: (_, name) => data => {
        const call = {name, data}; calls.push(call);
        return {then: success => { call.success = success; return {error: error => {call.error = error;}}; }};
    }});
    const routes = {getInputData: () => input, appNavigate: target => navigations.push(target)};
    const component = {getComponent: () => ({services}), getShellComponent: name => name === 'soss-routes' ? routes : name === 'app_popup' ? {open: (...args) => popups.push(args)} : {services}, Complete: data => completed.push(data)};
    const jquery = () => ({attr: () => {}, prop: () => {}}); jquery.notify = () => {};
    vm.runInNewContext(fs.readFileSync(path.join(tenant, file), 'utf8'), {
        WEBDOCK: {component: () => ({register: cb => cb(component)})},
        window: {location:{hash:'',href:'http://localhost/#/app/task-billing-estimates/estimates'},confirm:()=>true},
        document: {getElementById: () => ({}),head:{appendChild:()=>{}},createElement:()=>({})},
        URL, URLSearchParams, $, jQuery:jquery, console:{log:()=>{}}, setTimeout, clearTimeout, alert:()=>{}, confirm:()=>true,
        ...environment
    });
    function $(...args) { return jquery(...args); } $.notify = () => {};
    function take(name) { const call = calls.find(c => c.name === name && !c.used); assert.ok(call,'Expected '+name); call.used = true; return call; }
    return {component,state:component.vue.data,methods:component.vue.methods,calls,popups,completed,navigations,take,
        respond:(name,result)=>take(name).success({success:true,result})};
}
function estimate() {
    return {estimateId:12,projectId:7,projectName:'Example',startDate:'2026-12-01',endDate:'2026-12-31',taskType:'',currencyCode:'USD',billingCycle:'monthly',revision:1,status:'draft',customerId:5,customerName:'Customer',snapshot:{totalMinutes:61,unpricedMinutes:0,subtotal:101.67,decimalPlaces:2,lines:[],warnings:[],workLogs:[],logCount:1}};
}
function bootEstimates() {
    const app=harness('apps/task-billing-estimates/components/estimates/script.js',{projectId:'7',period:'specific',startDate:'2026-12-01',endDate:'2026-12-31',taskType:'Quality%20Assurance'});
    app.component.vue.onReady();
    app.respond('Options',{projects:[{projectId:7,name:'Example'}],taskTypes:['Support','Development','Quality Assurance']});
    app.respond('List',[]); return app;
}

function reportDownloadApp() {
    const downloads=[], urls=[], revoked=[];
    const body={appendChild:link=>{link.parentNode=body;},removeChild:link=>{link.parentNode=null;}};
    const app=harness('apps/task-billing-estimates/components/estimates/script.js',{}, {
        document:{body,createElement:()=>({click(){downloads.push({filename:this.download,url:this.href});}})},
        window:{location:{hash:''},atob:value=>Buffer.from(value,'base64').toString('binary')},
        URL:{createObjectURL:blob=>{urls.push(blob);return 'blob:test-report';},revokeObjectURL:url=>revoked.push(url)},
        Blob, setTimeout:callback=>callback()
    });
    app.component.vue.onReady();app.respond('Options',{projects:[],taskTypes:[]});
    app.state.current=estimate();
    return {...app,downloads,urls,revoked};
}

test('work report downloads the opened saved revision and locks duplicate requests',async()=>{
    const app=reportDownloadApp();
    app.state.filters={projectId:'999',startDate:'2020-01-01'};
    app.methods.downloadWorkReport();app.methods.downloadWorkReport();
    assert.equal(app.calls.filter(call=>call.name==='WorkReport').length,1);
    const request=app.take('WorkReport');assert.equal(request.data.estimateId,12);assert.equal(request.data.revision,1);
    assert.equal(request.data.projectId,undefined);assert.equal(app.state.busy,true);
    const pdf='%PDF-1.4\nOffline download test';
    request.success({success:true,result:{filename:'work-report-estimate-12.pdf',mime:'application/pdf',content:Buffer.from(pdf).toString('base64')}});
    assert.equal(app.downloads[0].filename,'work-report-estimate-12.pdf');assert.equal(await app.urls[0].text(),pdf);
    assert.equal(app.urls[0].type,'application/pdf');assert.equal(app.revoked[0],'blob:test-report');assert.equal(app.state.busy,false);
    assert.equal(app.state.current.estimateId,12);assert.equal(app.state.info[0],'Work-detail PDF downloaded.');
});

test('failed report leaves the estimate open and permits retry',()=>{
    const app=reportDownloadApp();const current=app.state.current;
    app.methods.downloadWorkReport();app.take('WorkReport').error({responseJSON:{result:'The estimate changed. Reload it.'}});
    assert.equal(app.state.current,current);assert.match(app.state.errors[0],/Reload/);assert.equal(app.state.busy,false);
    assert.equal(app.downloads.length,0);app.methods.downloadWorkReport();assert.equal(app.state.busy,true);
});

test('invalid report payload cannot be downloaded as a PDF',()=>{
    const app=reportDownloadApp();app.methods.downloadWorkReport();
    app.respond('WorkReport',{mime:'application/pdf',content:Buffer.from('<html>Error</html>').toString('base64')});
    assert.equal(app.downloads.length,0);assert.equal(app.urls.length,0);assert.match(app.state.errors[0],/PDF/);
    app.methods.downloadWorkReport();app.respond('WorkReport',{mime:'text/html',content:'bad'});
    assert.equal(app.downloads.length,0);assert.match(app.state.errors[0],/PDF/);assert.equal(app.state.busy,false);
});

test('report is available for linked and cancelled estimates without reopening invoice creation',()=>{
    const app=reportDownloadApp();app.state.current.status='cancelled';app.state.current.invoiceNo=42;
    app.methods.downloadWorkReport();assert.equal(app.take('WorkReport').data.estimateId,12);
    assert.equal(app.popups.length,0);assert.equal(app.calls.some(call=>call.name==='InvoiceDraft'),false);
});

test('report filters are carried into generation and a draft is saved',()=>{
    const app=bootEstimates(); assert.equal(app.state.filters.taskType,'Quality Assurance');
    app.methods.generate(); app.methods.generate();
    assert.equal(app.calls.filter(c=>c.name==='Generate').length,1);
    assert.equal(app.take('Generate').data.startDate,'2026-12-01');
});
test('regeneration uses the saved estimate identity, not edited filters',()=>{
    const app=bootEstimates(); app.state.current=estimate(); app.state.filters.startDate='2027-01-01';
    app.methods.regenerate(); const call=app.take('Generate');
    assert.equal(call.data.estimateId,12); assert.equal(call.data.revision,1); assert.equal(call.data.startDate,undefined);
    call.error({responseJSON:{result:'Report unavailable'}});
    assert.equal(app.state.current.snapshot.subtotal,101.67); assert.equal(app.state.busy,false);
});
test('invoice handoff opens the requested component with server-produced data',()=>{
    const app=bootEstimates(); app.state.current=estimate();
    app.methods.openInvoice(); const call=app.take('InvoiceDraft'); assert.equal(call.data.customerId,undefined);
    assert.equal(app.methods.selectCustomer,undefined,'Customer selection belongs to project Billing Settings.');
    const saved=estimate();saved.revision=2;
    call.success({success:true,result:{estimate:saved,input:{profileId:5,currencyCode:'USD',billingEstimateId:12,InvoiceItems:[{itemid:11,qty:61/60,price:100,uom:'Hourly',subtotal:101.67,total:101.67}]}}});
    assert.equal(app.popups[0][0],'profileapp.v1');assert.equal(app.popups[0][1],'frmInvoice');
    assert.equal(app.popups[0][2].InvoiceItems[0].price,100);
    assert.equal(app.popups[0][2].InvoiceItems[0].qty,61/60);
    assert.equal(app.popups[0][2].InvoiceItems[0].uom,'Hourly');
    let closed=false;app.popups[0][3]({status:'saved',invoiceNo:999},{close:()=>{closed=true;}});
    assert.equal(closed,true);assert.equal(app.state.current.status,'invoiced');assert.equal(app.state.current.invoiceNo,999);
    const completion=app.take('CompleteInvoice');assert.deepEqual(JSON.parse(JSON.stringify(completion.data)),{estimateId:12,invoiceNo:999});
    app.methods.openInvoice();assert.equal(app.calls.filter(c=>c.name==='InvoiceDraft').length,1);
    completion.success({success:true,result:{...saved,status:'invoiced',invoiceNo:999,revision:4}});
    app.respond('List',[app.state.current]);assert.match(app.state.info[0],/frozen/);
});
test('completion failure retains the invoice link and keeps the estimate frozen locally',()=>{
    const app=bootEstimates();app.state.current=estimate();app.methods.openInvoice();
    app.respond('InvoiceDraft',{estimate:estimate(),input:{}});
    app.popups[0][3]({status:'saved',invoiceNo:999},{close:()=>{}});
    app.take('CompleteInvoice').error({responseJSON:{result:'Network error'}});
    assert.equal(app.state.current.invoiceNo,999);assert.equal(app.state.current.status,'invoiced');
    app.methods.regenerate();app.methods.openInvoice();assert.equal(app.calls.filter(c=>c.name==='Generate').length,0);
    assert.equal(app.calls.filter(c=>c.name==='InvoiceDraft').length,1);
});
test('invoice view uses the reusable cancellation popup and refreshes the saved status',()=>{
    const app=bootEstimates();app.state.current={...estimate(),status:'invoiced',invoiceNo:999};
    app.methods.viewInvoice();assert.equal(app.popups[0][1],'frmInvoice-view-print');assert.equal(app.popups[0][2].tid,999);
    app.popups[0][3]({status:'invoice-cancelled',invoiceNo:999},{close:()=>{}});
    app.respond('Details',{...estimate(),status:'cancelled',invoiceNo:999});app.respond('List',[app.state.current]);
    assert.equal(app.state.current.status,'cancelled');assert.match(app.state.info[0],/available again/);
    app.state.filters.startDate='2027-01-01';app.methods.replacementEstimate();
    const replacement=app.take('Generate');assert.equal(replacement.data.estimateId,undefined);
    assert.equal(replacement.data.startDate,'2026-12-01');assert.equal(replacement.data.endDate,'2026-12-31');assert.equal(replacement.data.taskType,'');
});
test('source configuration navigation uses an absolute shell hash',()=>{
    const app=bootEstimates();app.methods.billingSettings();assert.equal(app.navigations[0],'#/app/task-tracker/billing-settings?projectId=7');
});

function bootInvoice(items, places = 3) {
    const app=harness('apps/profileapp.v1/components/frmInvoice/script.js');
    app.component.vue.onReady(null,{status:'internalcall',data:{mode:'create',profileId:5,profile:{id:5,name:'Customer',email:'test@example.test',contactno:'123'},currencyCode:'USD',currency:{code:'USD',decimalPlaces:places},billingEstimateId:12,billingEstimateRevision:2,InvoiceItems:items || [{itemid:11,name:'Work',qty:1,price:1.005,invType:'service'}]}});
    app.respond('CurrencyConfig',{code:'USD',decimalPlaces:places});app.respond('InvoiceTaxes',[{id:0,code:'NO_TAX',rate:0,isDefault:'Y'}]);
    return app;
}
test('invoice popup initializes profile, products, currency and source without route data',()=>{
    const app=bootInvoice();assert.equal(app.state.i_profile.id,5);assert.equal(app.state.popupMode,true);assert.equal(app.state.sourceEstimate,true);
    assert.equal(app.state.InvItems[0].price,1.005);assert.equal(app.state.total,'1.005');
    assert.equal(app.calls.find(call=>call.name==='CurrencyConfig').data.code,'USD');
    app.methods.savePreview();assert.equal(app.state.InvoiceToSave.currencycode,'USD');assert.equal(app.state.InvoiceToSave.billingEstimateId,12);
});
test('invoice save is locked and returns a popup completion instead of navigating',()=>{
    const app=bootInvoice();app.methods.savePreview();app.methods.save();app.methods.save();
    assert.equal(app.calls.filter(c=>c.name==='InvoiceSave').length,1);assert.equal(app.state.isBusy,true);
    app.respond('InvoiceSave',{...app.state.InvoiceToSave,invoiceNo:999});
    assert.equal(app.state.isBusy,false);assert.equal(app.completed[0].status,'saved');assert.equal(app.completed[0].invoiceNo,999);assert.equal(app.navigations.length,0);
});
test('invoice errors are visible and cancellation returns to the caller',()=>{
    const app=bootInvoice();app.methods.savePreview();app.methods.save();
    app.take('InvoiceSave').error({responseJSON:{result:'Estimate already invoiced'}});
    assert.equal(app.state.errors[0],'Estimate already invoiced');assert.equal(app.state.isBusy,false);
    app.methods.navigateBack();assert.equal(app.completed[0].status,'cancelled');assert.equal(app.navigations.length,0);
});

test('legacy customer route callers retain normal invoice navigation',()=>{
    const app=harness('apps/profileapp.v1/components/frmInvoice/script.js',{id:5});
    app.component.vue.onReady();assert.equal(app.state.popupMode,false);
    app.respond('Search',[{id:5,name:'Customer',email:'test@example.test',contactno:'123'}]);
    app.respond('CurrencyConfig',{code:'LKR',decimalPlaces:2});
    app.respond('InvoiceTaxes',[{id:0,code:'NO_TAX',rate:0,isDefault:'Y'}]);
    app.state.InvItems=[{itemid:11,name:'Service',qty:2,price:10,subtotal:20,total:20,discount:0,discount_percentage:0}];
    app.methods.savePreview();app.methods.save();app.respond('InvoiceSave',{...app.state.InvoiceToSave,invoiceNo:42});
    assert.equal(app.navigations[0],'../invoice?tid=42');assert.equal(app.completed.length,0);
});

test('routed invoice receives the jQuery container and loads the actual URL customer ID',()=>{
    const app=harness('apps/profileapp.v1/components/frmInvoice/script.js',{id:'1898547864'});
    const renderDiv={jquery:'3.7.1',data:()=>{throw new Error('Do not consume the container data() as invoice input.');}};
    app.component.vue.onReady(null,renderDiv,{queryParams:{}});
    assert.equal(app.state.popupMode,false);
    const lookup=app.take('Search');assert.equal(lookup.data.q,'id:1898547864');
    lookup.success({success:true,result:[{id:1898547864,name:'Selected customer',email:'customer@example.test',contactno:'123',address:'Example address',city:'Colombo',country:'Sri Lanka'}]});
    assert.equal(app.state.i_profile.id,1898547864);assert.equal(app.state.i_profile.name,'Selected customer');
    assert.equal(app.state.i_profile.address,'Example address');assert.equal(app.state.errors.length,0);
});

test('routed saved invoice view ignores jQuery data() and an empty downloader input',()=>{
    const app=harness('apps/profileapp.v1/components/frmInvoice-view-print/script.js',{tid:'42'});
    app.component.dataObject={};
    app.component.vue.onReady(null,{jquery:'3.7.1',data:()=>{}},{queryParams:{}});
    const lookup=app.take('q');assert.equal(lookup.data[0].search,'invoiceNo:42');
    lookup.success({success:true,result:{orderheader:[{invoiceNo:42,profileId:1898547864,name:'Selected customer',total:100,balance:100,status:'new'}],orderdetails:[]}});
    assert.equal(app.state.InvoiceToSave.name,'Selected customer');assert.equal(app.state.popupMode,false);
    app.methods.navigateBack();assert.equal(app.navigations[0],'..');assert.equal(app.completed.length,0);
});

test('downloader input remains supported when the second argument is a page container',()=>{
    const app=harness('apps/profileapp.v1/components/frmInvoice/script.js',{id:'999'});
    app.component.dataObject={mode:'create',profileId:5,profile:{id:5,name:'Popup customer'}};
    app.component.vue.onReady(null,{data:()=>{}});
    assert.equal(app.take('Search').data.q,'id:5');assert.equal(app.state.popupMode,true);
    assert.equal(app.state.i_profile.name,'Popup customer');
});

test('invoice popup preserves hourly/minute quantities and rates for repeated products',()=>{
    const app=bootInvoice([
        {itemid:11,name:'Development',qty:1433/60,uom:'Hourly',price:1000,subtotal:23883.33,total:23883.33,invType:'service'},
        {itemid:11,name:'Support',qty:17,uom:'Minutes',price:2.5,subtotal:42.5,total:42.5,invType:'service'}
    ],2);
    app.methods.savePreview();assert.equal(app.state.invoiceSave,true);
    const lines=app.state.InvoiceToSave.InvoiceItems;
    assert.equal(lines.length,2);assert.equal(lines[0].qty,1433/60);assert.equal(lines[0].uom,'Hourly');assert.equal(lines[0].price,1000);
    assert.equal(lines[1].qty,17);assert.equal(lines[1].uom,'Minutes');assert.equal(lines[1].price,2.5);assert.equal(app.state.InvoiceToSave.total,'23925.83');
});

test('source preview keeps exact per-line currency rounding',()=>{
    const app=bootInvoice([
        {itemid:11,name:'A',qty:1,uom:'Minutes',price:1.005,subtotal:1.01,total:1.01,invType:'service'},
        {itemid:11,name:'B',qty:1,uom:'Minutes',price:1.005,subtotal:1.01,total:1.01,invType:'service'}
    ],2);
    app.methods.savePreview();assert.equal(app.state.InvoiceToSave.total,'2.02');
});

for(const component of ['frmInvoice','frmInvoice-view-print']) {
    test(component+': reopening a saved estimate invoice uses its precise work lines',()=>{
        const app=harness('apps/profileapp.v1/components/'+component+'/script.js',{tid:99,mode:'view'});
        app.component.vue.onReady();
        app.respond('q',{orderheader:[{invoiceNo:99,billingEstimateId:2,status:'new',total:23883.33,detailsString:JSON.stringify([
            {itemid:11,qty:1433/60,price:1000,uom:'Hourly',total:23883.33}
        ])}],orderdetails:[{itemid:11,qty:1,price:23883.33,uom:'Mixed',total:23883.33}]});
        assert.equal(app.state.InvoiceToSave.InvoiceItems[0].qty,1433/60);
        assert.equal(app.state.InvoiceToSave.InvoiceItems[0].price,1000);
        assert.equal(app.state.InvoiceToSave.InvoiceItems[0].uom,'Hourly');
    });
}

test('invoice view prioritizes popup data and reports confirmed cancellation to its caller',()=>{
    const app=harness('apps/profileapp.v1/components/frmInvoice-view-print/script.js',{tid:111});
    app.component.vue.onReady(null,{status:'internalcall',data:{mode:'view',tid:999}});
    const query=app.take('q');assert.equal(query.data[0].search,'invoiceNo:999');
    query.success({success:true,result:{orderheader:[{invoiceNo:999,total:100,balance:100,paidamount:0,status:'new'}],orderdetails:[]}});
    assert.equal(app.state.canCancel,true);app.methods.cancelInvoice();app.methods.cancelInvoice();
    assert.equal(app.calls.filter(c=>c.name==='InvoiceCancelation').length,1);assert.equal(app.completed.length,0);
    app.respond('InvoiceCancelation',{invoiceNo:999,status:'cancelled',total:100,balance:0,PaymentComplete:'C',InvoiceItems:[]});
    assert.equal(app.completed[0].status,'invoice-cancelled');assert.equal(app.completed[0].invoiceNo,999);assert.equal(app.navigations.length,0);
});

test('failed invoice cancellation leaves the popup and billing reservation intact',()=>{
    const app=harness('apps/profileapp.v1/components/frmInvoice-view-print/script.js');
    app.component.vue.onReady(null,{status:'internalcall',data:{mode:'view',tid:999}});
    app.respond('q',{orderheader:[{invoiceNo:999,total:100,balance:100,status:'new'}],orderdetails:[]});
    app.methods.cancelInvoice();app.take('InvoiceCancelation').error({responseJSON:{result:'Cancellation failed'}});
    assert.equal(app.completed.length,0);assert.equal(app.state.invoiceCancelled,false);assert.equal(app.state.canceling,false);
});

for (const component of ['frmInvoice','frmInvoice-view-print']) {
    test(component+': invoice document renders each nonempty item note with the correct line',()=>{
        global.document={createElement:()=>({set innerHTML(value){this.textContent=value.replace(/&(?:lt|gt|amp|quot|apos);/g,entity=>({'&lt;':'<','&gt;':'>','&amp;':'&','&quot;':'"','&apos;':"'"}[entity]));},textContent:''})};
        const Vue=require(path.resolve(__dirname,'../davvag-core/localhost/apps/dock/shell/soss-routes-vue/vue.min.js'));
        const app=harness('apps/profileapp.v1/components/'+component+'/script.js');
        app.state.InvoiceToSave={invoiceNo:42,InvoiceItems:[
            {name:'Development',notes:'First note\nSecond line',price:100,qty:1},
            {name:'Support',notes:'Another item note',price:50,qty:1},
            {name:'No notes',notes:'',price:10,qty:1}
        ]};
        app.state.invoiceSave=true;
        const template=fs.readFileSync(path.join(tenant,'apps/profileapp.v1/components/'+component+'/partial.html'),'utf8');
        const compiled=Vue.compile('<div>'+template+'</div>');
        const view=new Vue({...app.component.vue,render:compiled.render,staticRenderFns:compiled.staticRenderFns});
        const cells=[];
        function visit(node){if(!node)return;if(Array.isArray(node)){node.forEach(visit);return;}if(node.data&&node.data.staticClass==='profile-line-notes')cells.push(node);(node.children||[]).forEach(visit);}
        function content(node){return (node.text||'')+(node.children||[]).map(content).join('');}
        visit(view._render());assert.equal(cells.length,2);assert.equal(content(cells[0]),'First note\nSecond line');assert.equal(content(cells[1]),'Another item note');
        assert.equal(cells[0].data.attrs.colspan,component==='frmInvoice'?'7':'6');
        view.$destroy();delete global.document;
    });

    test(component+': print window retains note markup and loads shared Profile styles',()=>{
        let html='',printed=false,closed=false;
        const app=harness('apps/profileapp.v1/components/'+component+'/script.js',{}, {
            document:{getElementById:()=>({innerHTML:'<table><tr><td class="profile-line-notes">Customer note &amp; details</td></tr></table>'})},
            window:{location:{href:'http://localhost/davvag-core/admin#/app/profileapp.v1/invoice?tid=42'},open:()=>({document:{open:()=>{},write:value=>{html=value;},close:()=>{}},focus:()=>{},print:()=>{printed=true;},close:()=>{closed=true;}})},
            setTimeout:callback=>callback()
        });
        app.methods.print();
        assert.match(html,/http:\/\/localhost\/davvag-core\/components\/profileapp.v1\/profile-style\/file\/profile-common.css\?v=/);
        assert.match(html,/profile-v1-app profile-transaction profile-print/);assert.match(html,/Customer note &amp; details/);
        assert.equal(printed,true);assert.equal(closed,true);
    });
}
