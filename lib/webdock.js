(function (w){

    var settings = {
        componentRepo: {},
        descriptorRepo:{},
        orderedPlugins : [],
        callbacks : {}
    };

    var currentState = "loading";
    var initializingPlugin;
    var assetLoadState = {};
    var preloadedAssets = {};

    function reportError(error){
        try {
            if (settings.callbacks.onError)
                settings.callbacks.onError(error);
            else if (w.console && w.console.error)
                w.console.error("Webdock could not load a component:", error);
        } catch (callbackError) {
            if (w.console && w.console.error)
                w.console.error(callbackError);
        }
    }

    function notifyCallback(callback, args){
        try {
            callback.apply(null, args);
        } catch (error) {
            reportError(error);
        }
    }

    function hasFailures(results){
        if (!results || results.success === false)
            return true;
        for (var i=0;i<results.length;i++)
            if (results[i].success === false)
                return true;
        return false;
    }

    var currentScript = document.currentScript || (function(){
        var scripts = document.getElementsByTagName("script");
        return scripts.length ? scripts[scripts.length - 1] : null;
    })();

    var webdockMainApp = currentScript ? currentScript.getAttribute('webdockapp') : null;

    function changeState(state, msg){
        currentState = state;
        if (settings.callbacks.onStatusChange)
            settings.callbacks.onStatusChange({state: state, message: msg});

        if (state === "loaded"){
            if (settings.callbacks.onReady)
                settings.callbacks.onReady();
        }
    }

    var Helpers = (function(){
        return {
            startsWith: function(haystack,str){
                return(haystack.indexOf(str) == 0);
            },
            paramsToArray : function (arr, argu, skipFirst){
                for (var i=0;i<argu.length;i++)
                if (!(i==0 && skipFirst))
                    arr.push(argu[i]);
                return arr;
            },
            getValueByPath : function (obj, path){
                var paths = path.split (".");
                var cObj = obj;

                for (var i=0;i<paths.length;i++){
                    cObj = cObj[paths[i]];
                    if (!cObj)
                        break;
                }

                return cObj;
            },
            pushUnique: function(arr, value){
                if (arr.indexOf(value) === -1)
                    arr.push(value);
                return arr;
            },
            toResourceObject: function(resource, defaultType){
                if (typeof(resource) === "string")
                    return {type: defaultType, location: resource};

                if (resource && defaultType && !resource.type)
                    resource.type = defaultType;

                return resource;
            },
            toArray: function(value){
                if (!value)
                    return [];

                return value.constructor === Array ? value : [value];
            },
            encodeQueryValue: function(value){
                return encodeURIComponent(value);
            },
            contains : function(value, searchFor){
                
                if (searchFor.constructor === Array){
                    for(var i=0;i<searchFor.length;i++){
                        if ((value || '').indexOf(searchFor[i]) > -1)
                            return true;
                    }
                    return false;
                }else {
                    return (value || '').indexOf(searchFor) > -1;
                }
            }
        };
    })();

    function WebdockPromise(logicFunc,params){
        var callbacks ={};
        var started = false;
        var resolved = false;
        var rejected = false;
        var delivered = false;
        var responseData;
        
        var ctrl = {
            resolve: function(data){
                resolved = true;
                responseData = data;
                if (!delivered && callbacks.success){
                    delivered = true;
                    callbacks.success(data);
                }
            },
            reject: function(data){
                rejected = true;
                responseData = data;
                if (!delivered && callbacks.error){
                    delivered = true;
                    callbacks.error(data);
                }
            }
        }
        function evaluate(){
            if (!delivered && resolved && callbacks.success){
                delivered = true;
                callbacks.success(responseData);
                return;
            }

            if (!delivered && rejected && callbacks.error){
                delivered = true;
                callbacks.error(responseData);
                return;
            }

            if (!started && (callbacks.success || callbacks.error)){
                started = true;
                try {
                    logicFunc(ctrl, params);
                } catch (error) {
                    ctrl.reject(error);
                }
            }
        }

        return {
            then: function(cb){
                callbacks.success= cb;
                evaluate();
                return this;
            },
            error: function (cb){
                callbacks.error = cb;
                evaluate();
                return this;
            }
        }   
    }

    function BackendRequestor(appId,compId, type){

        function call(params){
            return new WebdockPromise(function(ctrl, params){
                var url = "components/" + appId + "/" + compId + "/" + type + "/" + params.method;
                var stub = new AjaxRequestor(url, params.params ? params.params : undefined, params.type ? params.type : "GET");
                
                stub.success(function(result){
                    ctrl.resolve(result);
                })
                .error(function(result){
                    ctrl.reject(result);
                });
            }, params);
        }

        return {
            get: function(method){
                return call({method: method, type: "GET"});
            },
            post:function (method, params){
                return call({method: method, params: params, type: "POST"});
            }
        }
    }

    var dataCacheManager = (function (){
        var cache = {};

        return {
            has: function(key){
                return Object.prototype.hasOwnProperty.call(cache, key);
            },
            get: function(key){
                return cache[key];
            },
            set: function(key, value){
                cache[key] = value;
                return value;
            },
            clear: function(key){
                if (key)
                    delete cache[key];
                else
                    cache = {};
            }
        }
    })();

    function BackendFunction(appId,compId, type, sk,sv, extraParams){
        var br = new BackendRequestor(appId,compId, type);
        var meth = sv.method.toLowerCase();              
        
        function call(){

            var settingsObj;

            if (arguments.length >1)
                settingsObj = (meth === "get") ? arguments[1] : arguments[2];
            

            var routeObj = sv.route;
            if (!routeObj){
                routeObj = sk;
                
                if(extraParams && arguments.length > 0){
                    var getString = "?";
                    var paramObj = arguments[(meth === "get") ? 0 : 1];
                    var isFirst = true;
                    
                    for (var i=0;i<extraParams.length;i++){
                        var value = paramObj[extraParams[i]];
                        if (value !== undefined && value !== null){
                            if (!isFirst) getString+="&";
                            else isFirst = false;
                            getString += (encodeURIComponent(extraParams[i]) + "=" + Helpers.encodeQueryValue(value));
                        }
                    }
                    if (!isFirst)
                        routeObj += getString;   
                }
            }

            if (Helpers.contains(routeObj, "@")){
               var splitData = routeObj.split("/");
               var si = (meth === "get") ? 0 : 1;
               routeObj = "";
               for (var i=0;i<splitData.length;i++){
                   if (i > 0) routeObj +="/";

                   if (splitData[i][0] == "@"){
                       if (arguments.length > si)
                           routeObj += Helpers.encodeQueryValue(arguments[si]);
                       si++;
                   }else {
                       routeObj += splitData[i];
                   }
               }
            }

            if (routeObj[0] === "/")
                routeObj = routeObj.substring(1);

            if (meth === "get"){
                if (settingsObj){
                    if (settingsObj.enableCache){
                        var cacheKey = appId + "|" + compId + "|" + type + "|" + routeObj;

                        if (dataCacheManager.has(cacheKey)){
                            return new WebdockPromise(function(ctrl){
                                ctrl.resolve(dataCacheManager.get(cacheKey));
                            });
                        }

                        return new WebdockPromise(function(ctrl){
                            br.get(routeObj)
                            .then(function(data){
                                dataCacheManager.set(cacheKey, data);
                                ctrl.resolve(data);
                            })
                            .error(function(error){
                                ctrl.reject(error);
                            });
                        });
                    }
                }
                var parm = Helpers.paramsToArray([routeObj], arguments, false);
                return br.get.apply(this,parm);
            }
            else{
                var parm = Helpers.paramsToArray([routeObj, arguments[0]], arguments, true);
                return br.post.apply(this,parm);
            }
        }

        return call; 
    }

    function ComponentInstance(appId,compId, descriptor, appdescriptor){
        var regFunc, confFunc,statechangefunc;
        var state="normal";
        var exports =  {
            getAppDescriptor: function(){return appdescriptor;},
            getDescriptor: function(){return descriptor;},
            getAppId: function(){return appId;},
            getId: function(){return compId;},
            register: function(f){
                regFunc = f;
                exports.webdockRegistered = typeof f === "function";
                //delete this.register;
            },
            configure: function(f){
                confFunc = f;
                return this;
            },
            onLoad: function(){
                if (regFunc)
                    regFunc(this);
            },
            onConfigure: function(){
                if (confFunc)
                    confFunc(this);
            },
            getComponent: function(c){
                if(settings.componentRepo[appId][c]){
                    return settings.componentRepo[appId][c];
                }else{
                    alert("Componet Not Registered ["+appId+"/"+c+"]");
                }
            },
            getResource: function(type, params,cb){
                componentManager.downloadResource(type,params, appId, compId, function(data){
                    cb(data);
                });
            },
            getAppComponent: function(compAppId,c, cb){
                var canDownload = true;
                compAppId = compAppId ? compAppId : webdockMainApp;
                if (settings.componentRepo[compAppId])
                if (settings.componentRepo[compAppId][c] && settings.componentRepo[compAppId][c].webdockLoaded){
                    canDownload = false;
                    cb (settings.componentRepo[compAppId][c]);
                }
                    
                if (canDownload){
                    componentManager.downloadAppDescriptor(compAppId, function(descriptor){
                        if (!descriptor){
                            cb({error:true,message:"Application descriptor could not be loaded"});
                            return;
                        }
                        var componentVersion = descriptor && descriptor.description ? descriptor.description.version : undefined;
                        componentManager.getOnDemand(compAppId, descriptor, c, function(res,desc,inst){
                            if(inst){
                                try {
                                    if(inst.onLoad){
                                        inst.error=false;
                                        inst.onLoad();
                                        cb (inst);
                                    }else{
                                        console.log("Error [getAppComponent: Load is not diffined.] APPID:" +compAppId);
                                        console.log(inst);
                                        cb(inst);
                                        
                                    }
                                } catch (error) {
                                    cb({error:true,message:"app not loaded"});
                                    console.log("Error [getAppComponent: ]APPID:" +compAppId);
                                    console.log(error);
                                }
                                
                            }else{
                                cb({error:true,message:"Component could not be loaded",results:res});
                            }
                            
                        }, componentVersion);
                    });
                }
            },
            getShellComponent: function(c){
                if(settings.componentRepo[webdockMainApp][c]){
                    return settings.componentRepo[webdockMainApp][c];
                }else{
                    alert("Shell Componet Not Registered ["+webdockMainApp+"/"+c+"]");
                }
                
            },
            backend: function(o, type){
                if(!type)
                    type="service";
                return new BackendRequestor(appId,compId, type);
            },
            setState: function(s){
                state = s;
                if (statechangefunc)
                    statechangefunc(state);
            },
            getState:function(){
                return state;
            },
            onStateChange:function(func){
                statechangefunc = func;
            },
            ensureBackendHandlers: function(nextDescriptor){
                if (nextDescriptor)
                    descriptor = nextDescriptor;
                attachBackendHandlers(descriptor);
                return this;
            },
            componentId: compId
        }

        function injectBackendFunction(exportKey, type, mObj){
            exports[exportKey] = {}; 
            for (var sk in mObj){
                var sv = mObj[sk];
                if (sv.method)
                    exports[exportKey][sk] = new BackendFunction(appId,compId, type, sk,sv, sv.parameters);
            }
        }

        function attachBackendHandlers(sourceDescriptor){
            if (!sourceDescriptor)
                return;

            if (sourceDescriptor.serviceHandler){
                var mObj = sourceDescriptor.serviceHandler.methods; 
                if (mObj)
                injectBackendFunction("services","service", mObj);
            }

            if (sourceDescriptor.transformers){
                var mObj = sourceDescriptor.transformers; 
                injectBackendFunction("transformers","transform", mObj);
            }
        }

        attachBackendHandlers(descriptor);

        settings.componentRepo[appId][compId] = exports;

        return exports;
    }

    function AjaxRequestor(url, postParams, method){
        var sendObj;
        var sf, ef;
        var retries = 0;
        var maxNetworkRetries = 1;
        var started = false;

        function issueRequest(){
            changeState ("busy");
            $.ajax(sendObj);
        }

        function isNetworkError(data, textStatus){
            if (textStatus === "timeout")
                return true;

            if (textStatus === "abort")
                return false;

            return data && data.status === 0;
        }

        function errorFunc(data, textStatus, errorThrown){
            var requestMethod = (sendObj.method || sendObj.type || "GET").toUpperCase();
            if (requestMethod === "GET" && retries < maxNetworkRetries && isNetworkError(data, textStatus)){
                retries++;
                issueRequest();
                return;
            }

            changeState ("idle");
            if (ef)
                ef(data);
        }

        function successFunc(data){
            changeState ("idle");
            if (sf)
                sf (data);
        }

        function callRest(){
            if (started || (!sf && !ef)) return;
            started = true;

            if (typeof (url) === "string"){
                
                sendObj = {
                    url: url,
                    xhrFields: {withCredentials: true},
                    contentType: "application/json",
                    timeout: (method || "GET").toUpperCase() === "GET" ? 30000 : 0,
                    success: successFunc,
                    error: errorFunc
                }

                if (postParams){
                    var isFile = (typeof(File) !== "undefined" && postParams instanceof File) || (typeof(Blob) !== "undefined" && postParams instanceof Blob);

                    if (isFile){
                        sendObj.data = postParams;
                        sendObj.processData = false;
                    }
                    else {
                        if (typeof(postParams) === "string")
                            sendObj.data = postParams;
                        else
                            sendObj.data = JSON.stringify(postParams);
                    }
                    

                }

                if (method)
                    sendObj.method = method;

            }else{
                sendObj = url;
                if (sendObj.timeout === undefined && (sendObj.method || sendObj.type || "GET").toUpperCase() === "GET")
                    sendObj.timeout = 30000;
                sendObj.success = successFunc;
                sendObj.error = errorFunc;
            }

            issueRequest();
        }

        
        return {
            success: function (f){ sf = f; callRest(); return this;},
            error: function(f){ ef = f; callRest(); return this;}
        }
    }


    function ParallelAsyncIterator(arr, callbacks){
        var results = [];
       
        function evaluate(){
            if (results.length == arr.length){
                if (callbacks.complete)
                    callbacks.complete(results);
            }
        }

        function ParallelController(index){
            return {
                success: function(res){
                    var resObj = {index: index, object:arr[index], result: res, success: true};

                    results.push (resObj);

                    if (callbacks.completeOne)
                        callbacks.completeOne(resObj);
                    
                    evaluate();
                },
                error: function(res){
                    var resObj = {index: index, object:arr[index], result: res, success: false};
                    results.push (resObj);
                    
                    if (callbacks.completeOne)
                        callbacks.completeOne(resObj);

                    if (callbacks.error)
                        callbacks.error(resObj);

                    evaluate();
                }
            }
        };

        function next(){
            if (!arr.length){
                if (callbacks.complete)
                    callbacks.complete(results);
                return;
            }
            
            for (var i=0;i<arr.length;i++){
                    var controller = new ParallelController(i);
                    callbacks.logic(arr[i], controller);
            }

        }

        return {
            start: next
        }
    }

    function SequentialAsyncIterator(arr, callbacks){
        var index = -1;
        var results = [];

        var controller =  (function(){
            return {
                success: function(res){
                    var resObj = {index: index, object:arr[index], result: res, success: true};

                    results.push (resObj);

                    if (callbacks.completeOne)
                        callbacks.completeOne(resObj);

                    next();
                },
                error: function(res){
                    var resObj = {index: index, object:arr[index], result: res, success: false};
                    results.push (resObj);
                    
                    if (callbacks.completeOne)
                        callbacks.completeOne(resObj);

                    if (callbacks.error)
                        callbacks.error(resObj);
                    next();
                }
            }
        })();

        function next(){
            index++;

            if (index == arr.length){
                if (callbacks.complete)
                    callbacks.complete(results);
            }
            else
                callbacks.logic(arr[index], controller);
        }

        return {
            start: next
        }
    }

    function AsyncIterator(arr, isParallel){
        if (isParallel === undefined)
            isParallel = true;

        var callbacks = {};
        var iterator = isParallel ? new ParallelAsyncIterator(arr, callbacks) : new SequentialAsyncIterator(arr, callbacks);

        return {
            onComplete: function (cb){callbacks.complete = cb},
            onCompleteOne: function (cb){callbacks.completeOne = cb},
            onError: function (cb){ callbacks.error = cb },
            logic: function(cb){callbacks.logic = cb},
            start: iterator.start 
        }
    }

    function getAssetId(type, location){
        return "webdock-" + type + "-" + encodeURIComponent(location).replace(/[^a-zA-Z0-9_-]/g, "_");
    }

    function preloadAsset(location, type){
        var key = type + "|" + location;
        if (preloadedAssets[key])
            return;

        preloadedAssets[key] = true;

        var head = document.getElementsByTagName('head')[0];
        if (!head)
            return;

        var preload = document.createElement("link");
        preload.rel = "preload";
        preload.as = type;
        preload.href = location;
        head.appendChild(preload);
    }

    var componentDownloader = (function(){

        var callbacks = {};

        function fixUrl(url,appId,component,verid){
            if (typeof url !== "string" || !url)
                return null;
            if (Helpers.startsWith(url,"http") || Helpers.startsWith(url,"https")){
                return url;
            }else {
                if (Helpers.startsWith(url,"//"))
                    return  window.location.protocol +  url;
                else 
                    return "components/"  + appId + "/" + component + "/file/" + url + (verid ? ("?v=" + verid) : "");
            }
        }

        function queueMainScript(scriptInjectQueue, scriptObject){
            for (var i=0;i<scriptInjectQueue.length;i++){
                if (scriptInjectQueue[i].appId === scriptObject.appId && scriptInjectQueue[i].component === scriptObject.component && scriptInjectQueue[i].url === scriptObject.url)
                    return;
            }

            scriptInjectQueue.push(scriptObject);
        }
        
        function download(appId,component, scriptInjectQueue, appdescriptor, cb, verid){
            appId = appId ? appId: webdockMainApp;
            var requestor = new AjaxRequestor("components/" + appId + "/" + component + "/object?object=desc" + (verid ? ("&v=" + verid) : ""))
            .success(function(desc){
                if (!desc || desc.success !== true || !desc.result)
                    cb({success:false, result:desc || "Invalid component descriptor"});
                else{
                    var res = desc.result.resources;
                    if (res){
                        if (res.files || res.js || res.css){
                            var downComponents = [];
                            var downComponentKeys = {};

                            function addResource(resource, defaultType){
                                var item = Helpers.toResourceObject(resource, defaultType);
                                if (!item)
                                    return;

                                var key = (item.tag || item.type || defaultType || "") + "|" + (item.location || "");
                                if (downComponentKeys[key])
                                    return;

                                downComponentKeys[key] = true;
                                downComponents.push(item);
                            }

                            var jsResources = Helpers.toArray(res.js);
                            for (var i=0;i<jsResources.length;i++)
                                addResource(jsResources[i], "script");
                            
                            var cssResources = Helpers.toArray(res.css);
                            for (var i=0;i<cssResources.length;i++)
                                addResource(cssResources[i], "css");

                            var hasScript = false, hasView =false;
                            
                            var fileResources = Helpers.toArray(res.files);
                            for (var i=0;i<fileResources.length;i++){
                                var file = fileResources[i] || {};
                                if (file.type){
                                    if (file.type.toLowerCase() === "mainscript"){
                                        hasScript=true;
                                        file.url = "components/" + appId + "/" + component + "/file/" + file.location + (verid ? ("?v=" + verid) : "");
                                        desc.result.mainScript = file;
                                    }
                                    if (file.type.toLowerCase() === "mainview"){
                                        hasView=true;
                                        file.url = "components/" + appId + "/" + component + "/file/" + file.location + (verid ? ("?v=" + verid) : "");
                                        desc.result.mainView = file;
                                    }
                                }
                                addResource(file);
                            }

                            var shouldDownloadParallel = !desc.result.sequencialResourceDownload;
                            var iterator = new AsyncIterator(downComponents, shouldDownloadParallel);

                            iterator.logic(function(obj,ctrl){
                                var url;
                                var objType = obj.type ? obj.type.toLowerCase() : "";
                                if (obj.type || obj.tag)
                                    url = fixUrl(obj.location, appId, component,verid);

                                if (url){

                                    if (obj.tag){
                                        if (componentManager.hasLibrary(obj.tag)){
                                            ctrl.success({success:true});
                                        }else{
                                            var libraryInjector = new ScriptInjector();
                                            libraryInjector.onScriptLoaded(function(){
                                                componentManager.registerLibrary(obj,component);
                                                ctrl.success({success:true});
                                            }).onScriptError(function(result){
                                                ctrl.error({success:false, result: result});
                                            });
                                            libraryInjector.script(url);
                                        }
                                    } else {

                                        switch (objType){
                                            case "mainscript":
                                                preloadAsset(url, "script");
                                                ctrl.success({success:true});
                                                break;
                                            case "script":
                                                var scriptInjector = new ScriptInjector();
                                                scriptInjector.onScriptLoaded(function(){
                                                    ctrl.success({success:true});
                                                }).onScriptError(function(result){
                                                    ctrl.error({success:false, result: result});
                                                });
                                                scriptInjector.script(url);
                                                break;
                                            case "css":
                                                var cssInjector = new ScriptInjector();
                                                cssInjector.css(url);
                                                ctrl.success({success:true});
                                                break;
                                            default:
                                                var reqFile = new AjaxRequestor({url:url})
                                                .success(function(result){
                                                    if (objType == "view" || objType == "mainview")
                                                        obj.view = result;
                                                    ctrl.success({success:true});
                                                })
                                                .error(function(result){
                                                    ctrl.error({success:false, result: result});
                                                });
                                                break;
                                        }

                                    }

                                }else 
                                    ctrl.error({success:false, result: "Unknown file type in component descriptor"});
                                
                            });
                            iterator.onComplete(function(results){
                                // Do not execute a component whose dependencies or view failed.
                                if (!hasFailures(results)){
                                    for (var i=0;i<downComponents.length;i++){
                                        var obj = downComponents[i];
                                        if (obj.type && obj.type.toLowerCase() === "mainscript")
                                            queueMainScript(scriptInjectQueue, {appId: appId, type:"mainScript", component: component, url: fixUrl(obj.location, appId, component,verid), descriptor: desc.result, appDescriptor:appdescriptor});
                                    }
                                }
                                cb(results,desc.result, initializingPlugin);
                            });
                            iterator.start();

                        }else
                            cb ({success: false, result: "No files available in component resources"}); 
                            
                    }else 
                        cb ({success: false, result: "No Resources found in component descriptor"});
                }
            })
            .error (function(desc){
                console.log(desc);
                cb({success: false, result: desc});
            });
        }

        return {
            download: download,
            onScriptsLoaded: function(f){
                callbacks.onScriptsLoaded = f;
            }
        }
    })();

    var componentInjector = function(){

    }

    function ScriptInjector (hasCallback){
        if (hasCallback === undefined)
            hasCallback = true;

        var cb;
        var errorCb;

        function notifyQueue(id, eventName, arg){
            var state = assetLoadState[id];
            if (!state)
                return;

            var callbacks = state.callbacks;
            delete assetLoadState[id];

            for (var i=0;i<callbacks.length;i++){
                var callback = callbacks[i][eventName];
                if (callback)
                    notifyCallback(callback, [arg]);
            }
        }

        function addCallback(id){
            if (!assetLoadState[id])
                assetLoadState[id] = {callbacks: []};

            if (hasCallback)
                assetLoadState[id].callbacks.push({success: cb, error: errorCb});
        }

        function injectScript(location, componentInstance){
            try{
                var id = getAssetId("script", location);
                var existingScript = document.getElementById(id);

                if (existingScript && existingScript.getAttribute("data-webdock-loaded") === "true"){
                    if (hasCallback && cb)
                        setTimeout(function(){ cb(existingScript); }, 0);
                    return;
                }

                if (assetLoadState[id]){
                    addCallback(id);
                    return;
                }

                if (existingScript){
                    // An untracked or failed element is not proof that its script ran.
                    existingScript.parentNode.removeChild(existingScript);
                }

                var head= document.getElementsByTagName('head')[0];
                var sr = document.createElement('script');
                addCallback(id);

                sr.type= 'text/javascript';
                sr.async = false;
                sr.src= location;
                sr.id=id;
                // Keep late execution associated with its original component after a timeout.
                sr.webdockComponent = componentInstance;
                var finished = false;
                var timeoutId = setTimeout(function(){
                    fail(new Error("Script download timed out: " + location));
                }, 30000);

                function fail(error){
                    if (finished)
                        return;
                    finished = true;
                    clearTimeout(timeoutId);
                    sr.onload = sr.onerror = null;
                    if (sr.parentNode)
                        sr.parentNode.removeChild(sr);
                    notifyQueue(id, "error", error);
                }

                sr.onload = function(){
                    if (finished)
                        return;
                    finished = true;
                    clearTimeout(timeoutId);
                    sr.setAttribute("data-webdock-loaded", "true");
                    notifyQueue(id, "success", sr);
                };
                sr.onerror = fail;

                head.appendChild(sr);
            }catch(e){
                if (typeof fail === "function" && sr)
                    fail(e);
                else if (assetLoadState[id])
                    notifyQueue(id, "error", e);
                else if (errorCb)
                    errorCb(e);
                else
                    console.log(e);
            }
        }

        function injectCss(location){
            var id = getAssetId("css", location);
            if (document.getElementById(id))
                return;

            var head= document.getElementsByTagName('head')[0];
            var fileref = document.createElement("link");
            fileref.id = id;
            fileref.rel = "stylesheet";
            fileref.type = "text/css";
            fileref.href = location;
            head.appendChild(fileref);
        }

        return {
            css: injectCss,
            script: injectScript,
            onScriptLoaded: function(c){
                cb = c;
                return this;
            },
            onScriptError: function(c){
                errorCb = c;
                return this;
            }
        }
    }

    var componentManager = (function (){
        
        var callbacks = {};
        var descriptor;
        var htmlComponents;
        var injectionJobs = [];
        var injecting = false;
        var descriptorRequests = {};
        var descriptorVersions = {};

        function initialize(){
            downloadAppDescriptor(webdockMainApp, function(desc, error){
                if (!desc){
                    changeState("error", "The application descriptor could not be loaded.");
                    if (callbacks.init){
                        var initCallback = callbacks.init;
                        delete callbacks.init;
                        initCallback(undefined, error);
                    }
                }
                else{
                    descriptor = desc;
                    downloadComponents(undefined,undefined,undefined,descriptor.description ? descriptor.description.version : undefined);
                }
            });
        }

        function getMemoryApp(appId,compId){
            if(window["getOnDemandApp"])
            if(window["getOnDemandApp"][appId])
            if(window["getOnDemandApp"][appId][compId])
                return window["getOnDemandApp"][appId][compId]
            else
                return null; 
        }

        function isServiceComponent(appdescriptor, compId){
            if (!appdescriptor || !appdescriptor.components || !appdescriptor.components[compId])
                return false;

            var component = appdescriptor.components[compId];
            return component.type && component.type.toString().toLowerCase() === "service";
        }

        function hasUsableCachedInstance(appdescriptor, compId, instance){
            if (!instance || !instance.webdockLoaded)
                return false;

            if (isServiceComponent(appdescriptor, compId) && !instance.services)
                return false;

            return true;
        }

        function downloadAppDescriptor(appId, cb, verid){
            appId = appId ? appId : webdockMainApp;
            if (settings.descriptorRepo[appId] && (verid === undefined || descriptorVersions[appId] === verid)){
                cb(settings.descriptorRepo[appId]);
            }else {
                var requestKey = appId + "|" + (verid === undefined ? "" : verid);
                if (descriptorRequests[requestKey]){
                    descriptorRequests[requestKey].push(cb);
                    return;
                }
                descriptorRequests[requestKey] = [cb];

                function finish(result, error){
                    var pending = descriptorRequests[requestKey];
                    delete descriptorRequests[requestKey];
                    if (error)
                        reportError(error);
                    for (var i=0;i<pending.length;i++)
                        notifyCallback(pending[i], [result, error]);
                }

                var requestor = new AjaxRequestor("components/object/appdescriptor/" + appId + (verid ? ("?v=" + verid) : ""))
                .success(function(desc){
                    if (!desc || desc.success !== true || !desc.result || !desc.result.components){
                        finish(undefined, {appId:appId, message:"Invalid application descriptor", result:desc});
                        return;
                    }
                    settings.descriptorRepo[appId] = desc.result;
                    descriptorVersions[appId] = verid;
                    finish(desc.result);
                })
                .error(function(error){
                    finish(undefined, error);
                });
            }
        }

        function injectComponents(scriptQueue, cb){
            injectionJobs.push({scripts:scriptQueue.slice(), callback:cb});
            runInjectionJob();
        }

        function runInjectionJob(){
            if (injecting || !injectionJobs.length)
                return;
            injecting = true;
            var job = injectionJobs[0];
            var iterator_injector = new AsyncIterator(job.scripts,false);
            iterator_injector.logic(function(obj, ctl){
                var instance;

                function failScript(error){
                    delete settings.componentRepo[obj.appId][obj.component];
                    initializingPlugin = undefined;
                    // A script that threw before registering must be executable on retry.
                    var script = document.getElementById(getAssetId("script", obj.url));
                    if (script && script.parentNode)
                        script.parentNode.removeChild(script);
                    ctl.error(error);
                }

                try {
                    instance = settings.componentRepo[obj.appId][obj.component];
                    if (!instance)
                        instance = new ComponentInstance(obj.appId, obj.component, obj.descriptor, obj.appDescriptor);
                    else if (instance.ensureBackendHandlers)
                        instance.ensureBackendHandlers(obj.descriptor);
                    initializingPlugin = instance;

                    var existingScript = document.getElementById(getAssetId("script", obj.url));
                    if (!existingScript || existingScript.getAttribute("data-webdock-loaded") !== "true"){
                        instance.webdockRegistered = false;
                        instance.webdockLoaded = false;
                    }
                    var scriptInjector = new ScriptInjector();
                    scriptInjector.onScriptLoaded(function(){
                        if (!instance.webdockRegistered){
                            failScript(new Error("Component script did not register: " + obj.url));
                            return;
                        }
                        instance.webdockLoaded = true;
                        initializingPlugin = undefined;
                        ctl.success(true);
                    }).onScriptError(failScript);

                    scriptInjector.script(obj.url, instance);
                } catch (error) {
                    failScript(error);
                }

            });

            iterator_injector.onComplete(function(results){
                injectionJobs.shift();
                try {
                    job.callback(results);
                } finally {
                    injecting = false;
                    runInjectionJob();
                }
            });

            iterator_injector.start();
        }

        function downloadComponents(appId,appdescriptor,ondemandcallback, verid){
            var isOnDemand = true;
            if (!appId){
                isOnDemand = false;
                appId = webdockMainApp;
            }
            
            settings.componentRepo[appId] = settings.componentRepo[appId] || {};

            appdescriptor = appdescriptor? appdescriptor : descriptor;

            var downComponents = [];
            function finish(error){
                if (error){
                    reportError(error);
                    if (!isOnDemand)
                        changeState("error", "Application components could not be loaded.");
                }
                if (ondemandcallback)
                    notifyCallback(ondemandcallback, [error ? undefined : appdescriptor, error]);
                if (!isOnDemand && callbacks.init){
                    var initCallback = callbacks.init;
                    delete callbacks.init;
                    initCallback(error ? undefined : appdescriptor, error);
                }
            }

            if (!appdescriptor){
                finish({appId:appId, message:"Application descriptor is missing"});
                return;
            }
            if (appdescriptor.configuration && appdescriptor.configuration.webdock){
                
                if (htmlComponents && !isOnDemand)
                    for (var i=0;i<htmlComponents.length;i++)
                        Helpers.pushUnique(downComponents, htmlComponents[i]);
                    
                var onLoadComponents = Helpers.toArray(appdescriptor.configuration.webdock.onLoad);
                for (var i=0;i<onLoadComponents.length;i++)
                    Helpers.pushUnique(downComponents, onLoadComponents[i]);
                
                if (!isOnDemand)
                    settings.orderedPlugins = downComponents;

                var componentQueues = {};
                var iterator = new AsyncIterator(downComponents);
                iterator.logic(function(obj, ctrl){
                    var scriptQueue = componentQueues[obj] = [];
                    componentDownloader.download(appId,obj, scriptQueue, appdescriptor, function(result,desc){
                        if (hasFailures(result))
                            ctrl.error(result);
                        else
                            ctrl.success(result);
                    },verid);
                });
                iterator.onComplete(function(results){
                    if (hasFailures(results)){
                        finish({appId:appId, message:"Application resources could not be loaded", results:results});
                        return;
                    }
                    // Descriptor responses may arrive in any order; execute in configuration order.
                    var scriptQueue = [];
                    for (var i=0;i<downComponents.length;i++)
                        scriptQueue = scriptQueue.concat(componentQueues[downComponents[i]]);
                    injectComponents(scriptQueue, function(injected){
                        finish(hasFailures(injected) ? {appId:appId, message:"Component scripts could not be loaded", results:injected} : undefined);
                    });
                });
                iterator.start();
                return;
            }
            finish();
        }

        var libraries = {};
        function registerLibrary(obj, component){
            var _3c = libraries;
            if (!_3c[obj.tag])
                _3c[obj.tag] = {components: []}
            
            _3c[obj.tag].components.push(component);
        }

        function hasLibrary(lib){
            return libraries[lib] !== undefined;
        }


        function getOnDemand(appId,appdescriptor,compId,cb,verid){
            appId = appId ? appId : webdockMainApp;
            appdescriptor = appdescriptor ? appdescriptor : descriptor;

            window["getOnDemandApp"]=window["getOnDemandApp"]?window["getOnDemandApp"]:{};
            window["getOnDemandApp"][appId]=window["getOnDemandApp"][appId]?window["getOnDemandApp"][appId]:{};
            window["getOnDemandApp"][appId][compId]=window["getOnDemandApp"][appId][compId]?window["getOnDemandApp"][appId][compId]:{instance:null,results:null,desc:null};

            if(window["getOnDemandApp"][appId][compId].version === verid && hasUsableCachedInstance(appdescriptor, compId, window["getOnDemandApp"][appId][compId].instance)){
                cb(window["getOnDemandApp"][appId][compId].results,window["getOnDemandApp"][appId][compId].desc,window["getOnDemandApp"][appId][compId].instance);
                return;
            }

            if(window["getOnDemandApp"][appId][compId].pending){
                if (window["getOnDemandApp"][appId][compId].pendingVersion === verid)
                    window["getOnDemandApp"][appId][compId].pending.push(cb);
                else
                    window["getOnDemandApp"][appId][compId].pending.push(function(){
                        getOnDemand(appId,appdescriptor,compId,cb,verid);
                    });
                return;
            }

            window["getOnDemandApp"][appId][compId].pending = [cb];
            window["getOnDemandApp"][appId][compId].pendingVersion = verid;
            
            if (!settings.componentRepo[appId])
                settings.componentRepo[appId] = {};
                
            var scriptQueue = [];
            componentDownloader.download(appId,compId, scriptQueue, appdescriptor, function(results,desc){
                function finish(res){
                    var instance;
                    var failed = hasFailures(results) || hasFailures(res);

                    if (!failed && settings.componentRepo[appId][compId] && settings.componentRepo[appId][compId].webdockLoaded)
                        instance = settings.componentRepo[appId][compId];

                    if (!instance){
                        if (!hasFailures(results))
                            results = {success:false, result:"Component scripts could not be loaded", resources:results, scripts:res};
                        reportError({appId:appId, component:compId, message:"Component could not be loaded", results:results});
                    }
                    window["getOnDemandApp"][appId][compId].results=results;
                    window["getOnDemandApp"][appId][compId].instance=instance;
                    window["getOnDemandApp"][appId][compId].desc=desc;
                    window["getOnDemandApp"][appId][compId].version=verid;
                    var pendingCallbacks = window["getOnDemandApp"][appId][compId].pending || [];
                    delete window["getOnDemandApp"][appId][compId].pending;
                    delete window["getOnDemandApp"][appId][compId].pendingVersion;

                    for (var i=0;i<pendingCallbacks.length;i++)
                        notifyCallback(pendingCallbacks[i], [results,desc,instance]);
                }
                if (hasFailures(results))
                    finish([]);
                else
                    injectComponents(scriptQueue, finish);
            },verid);
        }

        function downloadResource(type,params,appId, compId, cb){
            params = params ? params : {};
            var paramList = "";
            for (var pKey in params){
                paramList += ("&" + encodeURIComponent(pKey) + "=" + Helpers.encodeQueryValue(params[pKey]));
            }
            
            new AjaxRequestor("components/" + appId + "/" + compId +  "/object?object=resource&resource=" + type + paramList)
            .success(function(desc){
                cb(desc.result);
            })
            .error(function(error){
                cb(error);                
            });
        }

        return {
            initialize: initialize,
            downloadAppDescriptor: downloadAppDescriptor,
            onInitialized: function(cb){
                callbacks.init = cb;
            },
            registerLibrary: registerLibrary,
            hasLibrary: hasLibrary,
            getOnDemand:  getOnDemand,
            downloadComponents: downloadComponents,
            downloadResource: downloadResource,
            getDescriptor: function (){ return descriptor; },
            setHtmlComponents: function(a){ htmlComponents = a;},
            getMemoryApp:getMemoryApp
        }
    })();

    function freezeUiComponent(componentid,isfrozen){
        var comp = settings.componentRepo[webdockMainApp][componentid];
        if (comp){
            var canFreeze = false;
            var uicomp = $("[webdock-component]").filter(function(){
                return $(this).attr("webdock-component") === componentid;
            });
            if (isfrozen === undefined){
                canFreeze = comp.getState() === "normal";
            }else {
                canFreeze = isfrozen;
            }

            if (canFreeze){
                uicomp.css('pointer-events', 'none');
                comp.setState("frozen");
            }else {
                uicomp.css('pointer-events', 'auto');
                comp.setState("normal");
            }

        }
    }

    w.WEBDOCK = {
        freezeUiComponent: freezeUiComponent,
        component: function(){
            return (document.currentScript && document.currentScript.webdockComponent) || initializingPlugin;
        },
        callRest: function (url, params){
            return new AjaxRequestor(url, params);
        },
        onStatusChange: function(f){
            settings.callbacks.onStatusChange = f;
        },
        onError: function (f){
            settings.callbacks.onError = f;
        },
        onReady: function(f){
            settings.callbacks.onReady = f;
        },
        componentManager: componentManager,
        helpers: Helpers
    };

     $(document).ready(function(){

       
        componentManager.onInitialized(function(descriptor){
            if (!descriptor)
                return;
            if (descriptor.description)
                if (descriptor.description.title)
                    document.title = descriptor.description.title;

            function callMethodInAllPlugins (callingMethod){
                for (var i=0; i<settings.orderedPlugins.length;i++){
                    var plugObj = settings.componentRepo[webdockMainApp][settings.orderedPlugins[i]];
                    if (plugObj)
                    if (plugObj[callingMethod])
                        plugObj[callingMethod]();
                }
            }

            callMethodInAllPlugins("onConfigure");
            callMethodInAllPlugins("onLoad");

            var viewPlugList = {};

            function renderUiComponents(element){

                element.find("[webdock-component]").each(function(i,el){
                    var pk = $(this).attr("webdock-component");
                    if (!viewPlugList[pk]){                
                        var plugObj = settings.componentRepo[webdockMainApp][pk];
                        if (plugObj){
                            var descObj = plugObj.getDescriptor();

                            if (descObj.mainView){
                                var jqObject = $(descObj.mainView.view);
                                $(this).html(jqObject);
                                renderUiComponents(jqObject);
                            }
                            
                            
                            viewPlugList[pk] = {name:pk, obj:plugObj, el: $(this)};
                        }else {
                            
                        }
                    }
                });
            }

            renderUiComponents($(document));
/*
            for (pk in settings.componentRepo){
                var plugObj = settings.componentRepo[pk]; 

                if (plugObj.onReady){
                    if (plugObj.type == "component"){
                        if (viewPlugList[pk])
                            plugObj.onReady(viewPlugList[pk].el);
                    }
                    else{
                        if (plugObj.type == "shell" || plugObj.type == "service")
                            plugObj.onReady();
                    }

                }
            }
*/

            for (var pk in viewPlugList){
                var p = viewPlugList[pk];
                if (p.obj.onReady){
                    if (!p.obj.onReadyCalled){
                        p.obj.onReady(p.el);
                        p.obj.onReadyCalled = true;
                    }
                }
            }

            changeState("loaded");

        });

        var initialHtmlComponentList = $("[webdock-component]");
        var htmlComponentsToDownload = [];
        initialHtmlComponentList.each(function(i,el){
            var componentName = $(this).attr("webdock-component");
            if (componentName)
                Helpers.pushUnique(htmlComponentsToDownload, componentName);
        });
        componentManager.setHtmlComponents(htmlComponentsToDownload);

        componentManager.initialize();

    });



})(window);
