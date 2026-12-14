#import "FFSSEConnection.h"

@interface FFSSEConnection () <NSURLSessionDataDelegate>
@property (nonatomic, strong) NSURL *url;
@property (nonatomic, strong) NSDictionary *headers;
@property (nonatomic, strong) NSURLSession *session;
@property (nonatomic, strong) NSURLSessionDataTask *task;
@property (nonatomic, strong) NSMutableData *buffer;
@property (nonatomic, assign) BOOL finished;
@property (nonatomic, assign) BOOL canceledByClient;
@property (nonatomic, assign) NSInteger statusCode;
@end

@implementation FFSSEConnection

- (instancetype)initWithURL:(NSURL *)url headers:(NSDictionary *)headers {
    self = [super init];
    if (self) {
        _url = url;
        _headers = headers ?: @{};
        _buffer = [NSMutableData data];
    }
    return self;
}

- (void)start {
    if (self.task) return;
    NSURLSessionConfiguration *config = [NSURLSessionConfiguration ephemeralSessionConfiguration];
    config.timeoutIntervalForRequest = 60 * 30;
    config.timeoutIntervalForResource = 60 * 60;
    NSOperationQueue *queue = [[NSOperationQueue alloc] init];
    queue.maxConcurrentOperationCount = 1;
    self.session = [NSURLSession sessionWithConfiguration:config delegate:self delegateQueue:queue];
    NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:self.url];
    request.HTTPMethod = @"GET";
    request.timeoutInterval = 60 * 30;
    [request setValue:@"text/event-stream" forHTTPHeaderField:@"Accept"];
    for (NSString *key in self.headers) {
        [request setValue:self.headers[key] forHTTPHeaderField:key];
    }
    self.task = [self.session dataTaskWithRequest:request];
    [self.task resume];
}

- (void)cancel {
    self.canceledByClient = YES;
    self.finished = YES;
    [self.task cancel];
    [self.session invalidateAndCancel];
    self.task = nil;
    self.session = nil;
}

- (void)URLSession:(NSURLSession *)session dataTask:(NSURLSessionDataTask *)dataTask didReceiveResponse:(NSURLResponse *)response completionHandler:(void (^)(NSURLSessionResponseDisposition))completionHandler {
    if ([response isKindOfClass:[NSHTTPURLResponse class]]) {
        self.statusCode = ((NSHTTPURLResponse *)response).statusCode;
        if (self.statusCode >= 400) {
            completionHandler(NSURLSessionResponseCancel);
            NSError *err = [NSError errorWithDomain:@"FFSSE" code:self.statusCode userInfo:@{NSLocalizedDescriptionKey: [NSString stringWithFormat:@"订阅运行事件失败（%ld）", (long)self.statusCode]}];
            if (self.onError) {
                dispatch_async(dispatch_get_main_queue(), ^{
                    self.onError(err);
                });
            }
            return;
        }
    }
    completionHandler(NSURLSessionResponseAllow);
}

- (void)URLSession:(NSURLSession *)session dataTask:(NSURLSessionDataTask *)dataTask didReceiveData:(NSData *)data {
    [self.buffer appendData:data];
    NSData *delimiter = [@"\n\n" dataUsingEncoding:NSUTF8StringEncoding];
    while (true) {
        NSRange range = [self.buffer rangeOfData:delimiter options:0 range:NSMakeRange(0, self.buffer.length)];
        if (range.location == NSNotFound) break;
        NSData *chunk = [self.buffer subdataWithRange:NSMakeRange(0, range.location)];
        [self.buffer replaceBytesInRange:NSMakeRange(0, range.location + range.length) withBytes:NULL length:0];
        NSString *chunkStr = [[NSString alloc] initWithData:chunk encoding:NSUTF8StringEncoding] ?: @"";
        NSMutableArray<NSString *> *dataLines = [NSMutableArray array];
        for (NSString *line in [chunkStr componentsSeparatedByString:@"\n"]) {
            if ([line hasPrefix:@"data:"]) {
                NSString *v = [[line substringFromIndex:5] stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceCharacterSet]];
                [dataLines addObject:v];
            }
        }
        if (dataLines.count == 0) continue;
        NSString *payload = [dataLines componentsJoinedByString:@"\n"];
        NSData *payloadData = [payload dataUsingEncoding:NSUTF8StringEncoding];
        id obj = payloadData ? [NSJSONSerialization JSONObjectWithData:payloadData options:0 error:nil] : nil;
        if (![obj isKindOfClass:[NSDictionary class]]) continue;
        NSDictionary *event = obj;
        NSString *type = [event[@"type"] isKindOfClass:[NSString class]] ? event[@"type"] : @"";
        dispatch_async(dispatch_get_main_queue(), ^{
            if (self.onEvent) self.onEvent(event);
        });
        if ([type hasPrefix:@"run."] && ([type isEqualToString:@"run.succeeded"] || [type isEqualToString:@"run.failed"] || [type isEqualToString:@"run.canceled"])) {
            self.finished = YES;
            [self cancel];
            dispatch_async(dispatch_get_main_queue(), ^{
                if (self.onComplete) self.onComplete();
            });
            break;
        }
    }
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task didCompleteWithError:(NSError *)error {
    if (self.finished) {
        if (!self.canceledByClient && self.onComplete) {
            dispatch_async(dispatch_get_main_queue(), ^{
                if (self.onComplete) self.onComplete();
            });
        }
        return;
    }
    self.finished = YES;
    if (error && !self.canceledByClient) {
        if (self.onError) {
            dispatch_async(dispatch_get_main_queue(), ^{
                self.onError(error);
            });
        }
    } else if (self.onComplete) {
        dispatch_async(dispatch_get_main_queue(), ^{
            if (self.onComplete) self.onComplete();
        });
    }
}

@end
