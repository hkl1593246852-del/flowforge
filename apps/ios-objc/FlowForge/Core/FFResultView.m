#import "FFResultView.h"
#import <AVKit/AVKit.h>
#import <AVFoundation/AVFoundation.h>
#import <objc/runtime.h>
#import "FFUtils.h"

static char kVideoURLKey;

@interface FFResultView ()
@property (nonatomic, strong) UIStackView *stack;
@end

@implementation FFResultView

- (instancetype)initWithFrame:(CGRect)frame {
    self = [super initWithFrame:frame];
    if (self) {
        _stack = [[UIStackView alloc] init];
        _stack.axis = UILayoutConstraintAxisVertical;
        _stack.spacing = 10;
        _stack.alignment = UIStackViewAlignmentFill;
        _stack.translatesAutoresizingMaskIntoConstraints = NO;
        [self addSubview:_stack];
        [NSLayoutConstraint activateConstraints:@[
            [_stack.topAnchor constraintEqualToAnchor:self.topAnchor],
            [_stack.leadingAnchor constraintEqualToAnchor:self.leadingAnchor],
            [_stack.trailingAnchor constraintEqualToAnchor:self.trailingAnchor],
            [_stack.bottomAnchor constraintEqualToAnchor:self.bottomAnchor]
        ]];
    }
    return self;
}

- (void)setResults:(NSArray *)results {
    for (UIView *v in [self.stack.arrangedSubviews copy]) {
        [self.stack removeArrangedSubview:v];
        [v removeFromSuperview];
    }
    if (![results isKindOfClass:[NSArray class]] || results.count == 0) {
        UILabel *empty = [FFUtils labelWithText:@"暂无结果" font:[UIFont systemFontOfSize:13] color:FFHexColor(0x64748b)];
        [self.stack addArrangedSubview:empty];
        return;
    }
    for (NSDictionary *item in results) {
        if (![item isKindOfClass:[NSDictionary class]]) continue;
        UIView *card = [[UIView alloc] init];
        card.backgroundColor = FFHexColor(0x111a2e);
        card.layer.cornerRadius = 10;
        card.layer.borderWidth = 1;
        card.layer.borderColor = FFHexColor(0x1e2a44).CGColor;
        card.translatesAutoresizingMaskIntoConstraints = NO;

        UIStackView *inner = [[UIStackView alloc] init];
        inner.axis = UILayoutConstraintAxisVertical;
        inner.spacing = 8;
        inner.translatesAutoresizingMaskIntoConstraints = NO;
        [card addSubview:inner];
        [NSLayoutConstraint activateConstraints:@[
            [inner.topAnchor constraintEqualToAnchor:card.topAnchor constant:10],
            [inner.leadingAnchor constraintEqualToAnchor:card.leadingAnchor constant:10],
            [inner.trailingAnchor constraintEqualToAnchor:card.trailingAnchor constant:-10],
            [inner.bottomAnchor constraintEqualToAnchor:card.bottomAnchor constant:-10]
        ]];

        NSString *label = FFStr(item[@"label"]);
        if (label.length == 0) label = @"结果";
        UILabel *head = [FFUtils labelWithText:label font:[UIFont systemFontOfSize:13 weight:UIFontWeightSemibold] color:FFHexColor(0xa5b4fc)];
        [inner addArrangedSubview:head];

        UIView *body = [self viewForValue:item[@"value"]];
        if (body) [inner addArrangedSubview:body];

        [self.stack addArrangedSubview:card];
    }
}

- (BOOL)isImageString:(NSString *)s {
    NSString *lower = s.lowercaseString;
    if ([lower hasPrefix:@"data:image/"]) return YES;
    return [lower containsString:@".png"] || [lower containsString:@".jpg"] || [lower containsString:@".jpeg"] || [lower containsString:@".webp"] || [lower containsString:@".gif"];
}

- (BOOL)isVideoString:(NSString *)s {
    NSString *lower = s.lowercaseString;
    if ([lower hasPrefix:@"data:video/"]) return YES;
    return [lower containsString:@".mp4"] || [lower containsString:@".webm"] || [lower containsString:@".mov"];
}

- (UIView *)imageViewForString:(NSString *)str {
    UIImageView *imageView = [[UIImageView alloc] init];
    imageView.contentMode = UIViewContentModeScaleAspectFit;
    imageView.backgroundColor = FFHexColor(0x0a1120);
    imageView.layer.cornerRadius = 8;
    imageView.clipsToBounds = YES;
    [imageView.heightAnchor constraintEqualToConstant:200].active = YES;
    imageView.translatesAutoresizingMaskIntoConstraints = NO;

    if ([str hasPrefix:@"data:image/"]) {
        NSRange comma = [str rangeOfString:@","];
        if (comma.location != NSNotFound) {
            NSString *b64 = [str substringFromIndex:comma.location + 1];
            NSData *data = [[NSData alloc] initWithBase64EncodedString:b64 options:NSDataBase64DecodingIgnoreUnknownCharacters];
            UIImage *image = data ? [UIImage imageWithData:data] : nil;
            if (image) {
                imageView.image = image;
            } else {
                return [FFUtils labelWithText:@"图片解码失败" font:[UIFont systemFontOfSize:13] color:FFHexColor(0xfca5a5)];
            }
        }
        return imageView;
    }
    NSURL *url = [NSURL URLWithString:str];
    if (!url) {
        return [FFUtils labelWithText:@"图片地址无效" font:[UIFont systemFontOfSize:13] color:FFHexColor(0xfca5a5)];
    }
    UIActivityIndicatorView *spinner = [[UIActivityIndicatorView alloc] initWithActivityIndicatorStyle:UIActivityIndicatorViewStyleMedium];
    spinner.color = FFHexColor(0x94a3b8);
    spinner.translatesAutoresizingMaskIntoConstraints = NO;
    [imageView addSubview:spinner];
    [NSLayoutConstraint activateConstraints:@[
        [spinner.centerXAnchor constraintEqualToAnchor:imageView.centerXAnchor],
        [spinner.centerYAnchor constraintEqualToAnchor:imageView.centerYAnchor]
    ]];
    [spinner startAnimating];
    [[[NSURLSession sharedSession] dataTaskWithURL:url completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        UIImage *image = data ? [UIImage imageWithData:data] : nil;
        dispatch_async(dispatch_get_main_queue(), ^{
            [spinner stopAnimating];
            if (image) {
                imageView.image = image;
            } else {
                imageView.image = nil;
            }
        });
    }] resume];
    return imageView;
}

- (void)playVideo:(UIButton *)sender {
    NSString *urlString = objc_getAssociatedObject(sender, &kVideoURLKey);
    NSURL *url = urlString.length ? [NSURL URLWithString:urlString] : nil;
    if (!url) return;
    AVPlayer *player = [AVPlayer playerWithURL:url];
    AVPlayerViewController *playerVC = [[AVPlayerViewController alloc] init];
    playerVC.player = player;
    [[FFUtils topViewController] presentViewController:playerVC animated:YES completion:^{
        [player play];
    }];
}

- (UIView *)viewForValue:(id)value {
    if (value == nil || value == [NSNull null]) {
        return [FFUtils labelWithText:@"（空）" font:[UIFont systemFontOfSize:13] color:FFHexColor(0x64748b)];
    }
    if ([value isKindOfClass:[NSString class]]) {
        NSString *str = value;
        if ([self isImageString:str] && str.length > 10) {
            return [self imageViewForString:str];
        }
        if ([self isVideoString:str] && (str.length > 0)) {
            UIButton *button = [FFUtils buttonWithTitle:@"▶ 播放视频" style:@"secondary"];
            objc_setAssociatedObject(button, &kVideoURLKey, str, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
            [button addTarget:self action:@selector(playVideo:) forControlEvents:UIControlEventTouchUpInside];
            button.contentHorizontalAlignment = UIControlContentHorizontalAlignmentLeft;
            return button;
        }
        UILabel *label = [FFUtils labelWithText:str.length ? str : @"（空）" font:[UIFont systemFontOfSize:14] color:FFHexColor(0xe2e8f0)];
        label.numberOfLines = 0;
        return label;
    }
    if ([value isKindOfClass:[NSNumber class]]) {
        return [FFUtils labelWithText:[value stringValue] font:[UIFont systemFontOfSize:14] color:FFHexColor(0xe2e8f0)];
    }
    if ([value isKindOfClass:[NSDictionary class]]) {
        NSDictionary *dict = value;
        if ([dict[@"image"] isKindOfClass:[NSString class]]) return [self viewForValue:dict[@"image"]];
        if ([dict[@"video"] isKindOfClass:[NSString class]]) return [self viewForValue:dict[@"video"]];
        if ([dict[@"url"] isKindOfClass:[NSString class]]) return [self viewForValue:dict[@"url"]];
    }
    if ([NSJSONSerialization isValidJSONObject:value]) {
        NSData *data = [NSJSONSerialization dataWithJSONObject:value options:NSJSONWritingPrettyPrinted error:nil];
        NSString *text = data ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : [value description];
        UILabel *label = [FFUtils labelWithText:text ?: @"" font:[UIFont monospacedSystemFontOfSize:12 weight:UIFontWeightRegular] color:FFHexColor(0xcbd5e1)];
        label.numberOfLines = 0;
        return label;
    }
    return [FFUtils labelWithText:[value description] ?: @"" font:[UIFont systemFontOfSize:13] color:FFHexColor(0xe2e8f0)];
}

@end
