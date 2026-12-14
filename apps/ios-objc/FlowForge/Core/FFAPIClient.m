#import "FFAPIClient.h"
#import "FFSession.h"
#import "FFUtils.h"

@implementation FFAPIClient

+ (instancetype)shared {
    static FFAPIClient *instance = nil;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        instance = [[FFAPIClient alloc] init];
    });
    return instance;
}

- (NSDictionary *)authHeaders {
    return [[FFSession shared] authHeaders];
}

- (NSURLSessionDataTask *)request:(NSString *)method
                             path:(NSString *)path
                             body:(id)body
                       completion:(FFAPICompletion)completion {
    NSString *base = [[FFSession shared] normalizedServerURL];
    NSString *full = [path hasPrefix:@"http://"] || [path hasPrefix:@"https://"] ? path : [NSString stringWithFormat:@"%@%@", base, path];
    NSURL *url = [NSURL URLWithString:full];
    if (!url) {
        NSError *err = [NSError errorWithDomain:@"FFAPI" code:-1 userInfo:@{NSLocalizedDescriptionKey: @"服务器地址无效"}];
        dispatch_async(dispatch_get_main_queue(), ^{ if (completion) completion(nil, err); });
        return nil;
    }
    NSMutableURLRequest *req = [NSMutableURLRequest requestWithURL:url];
    req.HTTPMethod = method;
    req.timeoutInterval = 120;
    NSDictionary *auth = [self authHeaders];
    for (NSString *key in auth) {
        [req setValue:auth[key] forHTTPHeaderField:key];
    }
    [req setValue:@"application/json" forHTTPHeaderField:@"Accept"];
    if (body != nil) {
        NSError *jsonErr = nil;
        NSData *data = [NSJSONSerialization dataWithJSONObject:body options:0 error:&jsonErr];
        if (!data) {
            NSError *err = [NSError errorWithDomain:@"FFAPI" code:-2 userInfo:@{NSLocalizedDescriptionKey: @"请求数据序列化失败"}];
            dispatch_async(dispatch_get_main_queue(), ^{ if (completion) completion(nil, err); });
            return nil;
        }
        req.HTTPBody = data;
        [req setValue:@"application/json" forHTTPHeaderField:@"Content-Type"];
    }

    NSURLSessionDataTask *task = [[NSURLSession sharedSession] dataTaskWithRequest:req completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        NSInteger status = 0;
        if ([response isKindOfClass:[NSHTTPURLResponse class]]) {
            status = ((NSHTTPURLResponse *)response).statusCode;
        }
        id json = nil;
        if (data.length > 0) {
            json = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
            if (json == nil) {
                json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
            }
        }
        if (error) {
            NSError *outErr = [NSError errorWithDomain:@"FFAPI" code:error.code userInfo:@{NSLocalizedDescriptionKey: @"无法连接服务器，请检查网络或服务器地址"}];
            dispatch_async(dispatch_get_main_queue(), ^{ if (completion) completion(nil, outErr); });
            return;
        }
        if (status >= 400) {
            NSString *msg = nil;
            if ([json isKindOfClass:[NSDictionary class]]) {
                id m = json[@"message"];
                if ([m isKindOfClass:[NSString class]]) msg = m;
                else if ([m isKindOfClass:[NSArray class]]) msg = [m componentsJoinedByString:@"; "];
                if (!msg && json[@"code"]) msg = FFStr(json[@"code"]);
            }
            if (msg.length == 0 && [json isKindOfClass:[NSString class]]) msg = json;
            if (msg.length == 0) msg = [NSString stringWithFormat:@"请求失败（%ld）", (long)status];
            NSMutableDictionary *info = [NSMutableDictionary dictionary];
            info[NSLocalizedDescriptionKey] = msg;
            if ([json isKindOfClass:[NSDictionary class]]) {
                if (json[@"code"]) info[@"code"] = json[@"code"];
                if (json[@"issues"]) info[@"issues"] = json[@"issues"];
            }
            NSError *outErr = [NSError errorWithDomain:@"FFAPI" code:status userInfo:info];
            dispatch_async(dispatch_get_main_queue(), ^{ if (completion) completion(json, outErr); });
            return;
        }
        dispatch_async(dispatch_get_main_queue(), ^{ if (completion) completion(json, nil); });
    }];
    [task resume];
    return task;
}

- (void)healthWithCompletion:(FFAPICompletion)completion {
    [self request:@"GET" path:@"/health" body:nil completion:completion];
}

- (void)updateMeWithDisplayName:(NSString *)displayName completion:(FFAPICompletion)completion {
    [self request:@"PATCH" path:@"/me" body:@{@"displayName": displayName ?: @""} completion:completion];
}

- (void)supabaseSignInWithEmail:(NSString *)email password:(NSString *)password completion:(FFAPICompletion)completion {
    FFSession *session = [FFSession shared];
    NSString *base = session.supabaseURL;
    while ([base hasSuffix:@"/"]) base = [base substringToIndex:base.length - 1];
    if (base.length == 0 || session.supabaseAnonKey.length == 0) {
        NSError *err = [NSError errorWithDomain:@"FFAPI" code:-3 userInfo:@{NSLocalizedDescriptionKey: @"请先填写 Supabase URL 与 Anon Key"}];
        dispatch_async(dispatch_get_main_queue(), ^{ if (completion) completion(nil, err); });
        return;
    }
    NSURL *url = [NSURL URLWithString:[NSString stringWithFormat:@"%@/auth/v1/token?grant_type=password", base]];
    NSMutableURLRequest *req = [NSMutableURLRequest requestWithURL:url];
    req.HTTPMethod = @"POST";
    [req setValue:session.supabaseAnonKey forHTTPHeaderField:@"apikey"];
    [req setValue:@"application/json" forHTTPHeaderField:@"Content-Type"];
    req.HTTPBody = [NSJSONSerialization dataWithJSONObject:@{@"email": email, @"password": password} options:0 error:nil];
    [[[NSURLSession sharedSession] dataTaskWithRequest:req completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        NSInteger status = [response isKindOfClass:[NSHTTPURLResponse class]] ? ((NSHTTPURLResponse *)response).statusCode : 0;
        id json = data.length ? [NSJSONSerialization JSONObjectWithData:data options:0 error:nil] : nil;
        if (error || status >= 400) {
            NSString *msg = nil;
            if ([json isKindOfClass:[NSDictionary class]]) {
                msg = json[@"error_description"] ?: json[@"msg"] ?: json[@"message"];
            }
            if (msg.length == 0) msg = error ? @"无法连接 Supabase" : [NSString stringWithFormat:@"登录失败（%ld）", (long)status];
            NSError *outErr = [NSError errorWithDomain:@"FFAPI" code:status ?: -4 userInfo:@{NSLocalizedDescriptionKey: msg}];
            dispatch_async(dispatch_get_main_queue(), ^{ if (completion) completion(nil, outErr); });
            return;
        }
        dispatch_async(dispatch_get_main_queue(), ^{ if (completion) completion(json, nil); });
    }] resume];
}

- (void)supabaseSignUpWithEmail:(NSString *)email password:(NSString *)password name:(NSString *)name completion:(FFAPICompletion)completion {
    FFSession *session = [FFSession shared];
    NSString *base = session.supabaseURL;
    while ([base hasSuffix:@"/"]) base = [base substringToIndex:base.length - 1];
    if (base.length == 0 || session.supabaseAnonKey.length == 0) {
        NSError *err = [NSError errorWithDomain:@"FFAPI" code:-3 userInfo:@{NSLocalizedDescriptionKey: @"请先填写 Supabase URL 与 Anon Key"}];
        dispatch_async(dispatch_get_main_queue(), ^{ if (completion) completion(nil, err); });
        return;
    }
    NSURL *url = [NSURL URLWithString:[NSString stringWithFormat:@"%@/auth/v1/signup", base]];
    NSMutableURLRequest *req = [NSMutableURLRequest requestWithURL:url];
    req.HTTPMethod = @"POST";
    [req setValue:session.supabaseAnonKey forHTTPHeaderField:@"apikey"];
    [req setValue:@"application/json" forHTTPHeaderField:@"Content-Type"];
    NSDictionary *body = @{@"email": email, @"password": password, @"data": @{@"full_name": name ?: [email componentsSeparatedByString:@"@"].firstObject ?: @"用户"}};
    req.HTTPBody = [NSJSONSerialization dataWithJSONObject:body options:0 error:nil];
    [[[NSURLSession sharedSession] dataTaskWithRequest:req completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        NSInteger status = [response isKindOfClass:[NSHTTPURLResponse class]] ? ((NSHTTPURLResponse *)response).statusCode : 0;
        id json = data.length ? [NSJSONSerialization JSONObjectWithData:data options:0 error:nil] : nil;
        if (error || status >= 400) {
            NSString *msg = nil;
            if ([json isKindOfClass:[NSDictionary class]]) {
                msg = json[@"error_description"] ?: json[@"msg"] ?: json[@"message"];
            }
            if (msg.length == 0) msg = error ? @"无法连接 Supabase" : [NSString stringWithFormat:@"注册失败（%ld）", (long)status];
            NSError *outErr = [NSError errorWithDomain:@"FFAPI" code:status ?: -4 userInfo:@{NSLocalizedDescriptionKey: msg}];
            dispatch_async(dispatch_get_main_queue(), ^{ if (completion) completion(nil, outErr); });
            return;
        }
        dispatch_async(dispatch_get_main_queue(), ^{ if (completion) completion(json, nil); });
    }] resume];
}

- (void)listNodesWithCompletion:(FFAPICompletion)completion {
    [self request:@"GET" path:@"/nodes" body:nil completion:completion];
}

- (void)listWorkflowsWithCompletion:(FFAPICompletion)completion {
    [self request:@"GET" path:@"/workflows" body:nil completion:completion];
}

- (void)createWorkflowWithTitle:(NSString *)title completion:(FFAPICompletion)completion {
    [self request:@"POST" path:@"/workflows" body:@{@"title": title ?: @"未命名工作流"} completion:completion];
}

- (void)getWorkflow:(NSString *)workflowId completion:(FFAPICompletion)completion {
    [self request:@"GET" path:[NSString stringWithFormat:@"/workflows/%@", workflowId] body:nil completion:completion];
}

- (void)updateWorkflow:(NSString *)workflowId patch:(NSDictionary *)patch completion:(FFAPICompletion)completion {
    [self request:@"PATCH" path:[NSString stringWithFormat:@"/workflows/%@", workflowId] body:patch completion:completion];
}

- (void)deleteWorkflow:(NSString *)workflowId completion:(FFAPICompletion)completion {
    [self request:@"DELETE" path:[NSString stringWithFormat:@"/workflows/%@", workflowId] body:nil completion:completion];
}

- (void)validateWorkflow:(NSString *)workflowId completion:(FFAPICompletion)completion {
    [self request:@"POST" path:[NSString stringWithFormat:@"/workflows/%@/validate", workflowId] body:@{} completion:completion];
}

- (void)createRunForWorkflow:(NSString *)workflowId inputs:(NSDictionary *)inputs completion:(FFAPICompletion)completion {
    [self request:@"POST" path:[NSString stringWithFormat:@"/workflows/%@/runs", workflowId] body:@{@"inputs": inputs ?: @{}} completion:completion];
}

- (void)getRun:(NSString *)runId completion:(FFAPICompletion)completion {
    [self request:@"GET" path:[NSString stringWithFormat:@"/runs/%@", runId] body:nil completion:completion];
}

- (void)cancelRun:(NSString *)runId completion:(FFAPICompletion)completion {
    [self request:@"POST" path:[NSString stringWithFormat:@"/runs/%@/cancel", runId] body:@{} completion:completion];
}

- (FFSSEConnection *)streamRunEvents:(NSString *)runId
                             onEvent:(void (^)(NSDictionary *))onEvent
                             onError:(void (^)(NSError *))onError
                          onComplete:(void (^)(void))onComplete {
    NSString *base = [[FFSession shared] normalizedServerURL];
    NSString *full = [NSString stringWithFormat:@"%@/runs/%@/events", base, runId];
    FFSSEConnection *conn = [[FFSSEConnection alloc] initWithURL:[NSURL URLWithString:full] headers:[self authHeaders]];
    conn.onEvent = onEvent;
    conn.onError = onError;
    conn.onComplete = onComplete;
    [conn start];
    return conn;
}

- (void)listNodePackagesWithCompletion:(FFAPICompletion)completion {
    [self request:@"GET" path:@"/node-packages/mine" body:nil completion:completion];
}

- (void)createNodePackage:(NSDictionary *)dto completion:(FFAPICompletion)completion {
    [self request:@"POST" path:@"/node-packages" body:dto completion:completion];
}

- (void)publishNodePackage:(NSString *)packageId completion:(FFAPICompletion)completion {
    [self request:@"POST" path:[NSString stringWithFormat:@"/node-packages/%@/publish", packageId] body:@{} completion:completion];
}

- (void)disableNodePackage:(NSString *)packageId completion:(FFAPICompletion)completion {
    [self request:@"POST" path:[NSString stringWithFormat:@"/node-packages/%@/disable", packageId] body:@{} completion:completion];
}

- (void)deleteNodePackage:(NSString *)packageId completion:(FFAPICompletion)completion {
    [self request:@"DELETE" path:[NSString stringWithFormat:@"/node-packages/%@", packageId] body:nil completion:completion];
}

- (void)createAgentSessionWithWorkflowId:(NSString *)workflowId completion:(FFAPICompletion)completion {
    NSMutableDictionary *body = [NSMutableDictionary dictionary];
    if (workflowId.length) body[@"workflowId"] = workflowId;
    [self request:@"POST" path:@"/agent/sessions" body:body completion:completion];
}

- (void)sendAgentMessage:(NSString *)sessionId
                 content:(NSString *)content
            currentGraph:(NSDictionary *)graph
              workflowId:(NSString *)workflowId
              completion:(FFAPICompletion)completion {
    NSMutableDictionary *body = [NSMutableDictionary dictionary];
    body[@"content"] = content ?: @"";
    if (graph) body[@"currentGraph"] = graph;
    if (workflowId.length) body[@"workflowId"] = workflowId;
    [self request:@"POST" path:[NSString stringWithFormat:@"/agent/sessions/%@/messages", sessionId] body:body completion:completion];
}

- (void)listAppsWithQuery:(NSString *)query category:(NSString *)category completion:(FFAPICompletion)completion {
    NSMutableString *path = [NSMutableString stringWithString:@"/apps"];
    NSMutableArray *parts = [NSMutableArray array];
    if (query.length > 0) {
        NSString *enc = [query stringByAddingPercentEncodingWithAllowedCharacters:[NSCharacterSet URLQueryAllowedCharacterSet]] ?: query;
        [parts addObject:[NSString stringWithFormat:@"q=%@", enc]];
    }
    if (category.length > 0) {
        NSString *enc = [category stringByAddingPercentEncodingWithAllowedCharacters:[NSCharacterSet URLQueryAllowedCharacterSet]] ?: category;
        [parts addObject:[NSString stringWithFormat:@"category=%@", enc]];
    }
    if (parts.count > 0) {
        [path appendFormat:@"?%@", [parts componentsJoinedByString:@"&"]];
    }
    [self request:@"GET" path:path body:nil completion:completion];
}

- (void)getApp:(NSString *)slug completion:(FFAPICompletion)completion {
    [self request:@"GET" path:[NSString stringWithFormat:@"/apps/%@", slug] body:nil completion:completion];
}

- (void)createApp:(NSDictionary *)dto completion:(FFAPICompletion)completion {
    [self request:@"POST" path:@"/apps" body:dto completion:completion];
}

- (void)publishApp:(NSString *)appId completion:(FFAPICompletion)completion {
    [self request:@"POST" path:[NSString stringWithFormat:@"/apps/%@/publish", appId] body:@{} completion:completion];
}

- (void)unpublishApp:(NSString *)appId completion:(FFAPICompletion)completion {
    [self request:@"POST" path:[NSString stringWithFormat:@"/apps/%@/unpublish", appId] body:@{} completion:completion];
}

- (void)runApp:(NSString *)slug inputs:(NSDictionary *)inputs completion:(FFAPICompletion)completion {
    [self request:@"POST" path:[NSString stringWithFormat:@"/apps/%@/runs", slug] body:@{@"inputs": inputs ?: @{}} completion:completion];
}

- (void)listAppRuns:(NSString *)slug completion:(FFAPICompletion)completion {
    [self request:@"GET" path:[NSString stringWithFormat:@"/apps/%@/runs", slug] body:nil completion:completion];
}

- (void)remixApp:(NSString *)slug completion:(FFAPICompletion)completion {
    [self request:@"POST" path:[NSString stringWithFormat:@"/apps/%@/remix", slug] body:@{} completion:completion];
}

@end
