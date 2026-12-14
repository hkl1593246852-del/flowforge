#import "FFUtils.h"

NSString *FFStr(id value) {
    if (value == nil || value == (id)[NSNull null]) return @"";
    if ([value isKindOfClass:[NSString class]]) return value;
    if ([value isKindOfClass:[NSNumber class]]) return [value stringValue];
    return [value description];
}

NSDictionary *FFDict(id value) {
    if ([value isKindOfClass:[NSDictionary class]]) return value;
    return @{};
}

NSArray *FFArr(id value) {
    if ([value isKindOfClass:[NSArray class]]) return value;
    return @[];
}

NSString *FFNewId(NSString *prefix) {
    uint32_t r = arc4random_uniform(0xFFFFFF);
    return [NSString stringWithFormat:@"%@_%llu_%06x", prefix, (unsigned long long)([[NSDate date] timeIntervalSince1970] * 1000), r];
}

NSString *FFJSONString(id obj) {
    if (obj == nil) return @"";
    if (![NSJSONSerialization isValidJSONObject:obj]) return [obj description] ?: @"";
    NSError *err = nil;
    NSData *data = [NSJSONSerialization dataWithJSONObject:obj options:0 error:&err];
    if (!data) return @"";
    return [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] ?: @"";
}

id FFJSONParse(NSString *string, NSError **error) {
    if (string.length == 0) return nil;
    NSData *data = [string dataUsingEncoding:NSUTF8StringEncoding];
    if (!data) return nil;
    return [NSJSONSerialization JSONObjectWithData:data options:0 error:error];
}

UIColor *FFHexColor(uint32_t hex) {
    return [UIColor colorWithRed:((hex >> 16) & 0xFF) / 255.0
                           green:((hex >> 8) & 0xFF) / 255.0
                            blue:(hex & 0xFF) / 255.0
                           alpha:1.0];
}

NSString *FFCategoryTitle(NSString *category) {
    static NSDictionary *map = nil;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        map = @{
            @"input": @"输入",
            @"llm": @"LLM",
            @"image": @"图片",
            @"video": @"视频",
            @"transform": @"转换",
            @"output": @"输出"
        };
    });
    NSString *t = map[category];
    return t ?: category;
}

UIColor *FFCategoryColor(NSString *category) {
    static NSDictionary *map = nil;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        map = @{
            @"input": FFHexColor(0x38bdf8),
            @"llm": FFHexColor(0xa78bfa),
            @"image": FFHexColor(0xf472b6),
            @"video": FFHexColor(0xfb923c),
            @"transform": FFHexColor(0x34d399),
            @"output": FFHexColor(0xfacc15)
        };
    });
    UIColor *c = map[category];
    return c ?: FFHexColor(0x94a3b8);
}

NSString *FFFormatDate(NSString *iso) {
    if (iso.length == 0) return @"";
    static NSISO8601DateFormatter *isoFormatter = nil;
    static NSDateFormatter *outFormatter = nil;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        isoFormatter = [[NSISO8601DateFormatter alloc] init];
        isoFormatter.formatOptions = NSISO8601DateFormatWithInternetDateTime | NSISO8601DateFormatWithFractionalSeconds;
        outFormatter = [[NSDateFormatter alloc] init];
        outFormatter.dateFormat = @"yyyy-MM-dd HH:mm";
    });
    NSDate *date = [isoFormatter dateFromString:iso];
    if (!date) {
        NSISO8601DateFormatter *alt = [[NSISO8601DateFormatter alloc] init];
        date = [alt dateFromString:iso];
    }
    if (!date) return iso;
    return [outFormatter stringFromDate:date];
}

@implementation FFUtils

+ (void)applyAppearance {
    UIColor *bg = FFHexColor(0x070b14);
    UIColor *panel = FFHexColor(0x0d1424);
    UIColor *text = FFHexColor(0xe2e8f0);
    UIColor *muted = FFHexColor(0x94a3b8);
    UIColor *primary = FFHexColor(0x6366f1);

    UINavigationBarAppearance *nav = [[UINavigationBarAppearance alloc] init];
    nav.configureWithOpaqueBackground;
    nav.backgroundColor = panel;
    nav.titleTextAttributes = @{NSForegroundColorAttributeName: text};
    nav.largeTitleTextAttributes = @{NSForegroundColorAttributeName: text};
    [UINavigationBar appearance].standardAppearance = nav;
    [UINavigationBar appearance].scrollEdgeAppearance = nav;
    [UINavigationBar appearance].compactAppearance = nav;
    [UINavigationBar appearance].tintColor = FFHexColor(0xa5b4fc);

    UITabBarAppearance *tab = [[UITabBarAppearance alloc] init];
    tab.configureWithOpaqueBackground;
    tab.backgroundColor = panel;
    tab.stackedLayoutAppearance.normal.iconColor = muted;
    tab.stackedLayoutAppearance.normal.titleTextAttributes = @{NSForegroundColorAttributeName: muted};
    tab.stackedLayoutAppearance.selected.iconColor = FFHexColor(0x818cf8);
    tab.stackedLayoutAppearance.selected.titleTextAttributes = @{NSForegroundColorAttributeName: FFHexColor(0x818cf8)};
    [UITabBar appearance].standardAppearance = tab;
    [UITabBar appearance].scrollEdgeAppearance = tab;
    [UITabBar appearance].tintColor = FFHexColor(0x818cf8);

    [UITableView appearance].backgroundColor = bg;
    [UITableView appearance].separatorColor = FFHexColor(0x1e2a44);
    [UITableViewCell appearance].backgroundColor = panel;
    [UIScrollView appearance].backgroundColor = bg;
}

+ (UIViewController *)topViewController {
    UIWindow *window = nil;
    for (UIScene *scene in [UIApplication sharedApplication].connectedScenes) {
        if ([scene isKindOfClass:[UIWindowScene class]]) {
            for (UIWindow *w in ((UIWindowScene *)scene).windows) {
                if (w.isKeyWindow) {
                    window = w;
                    break;
                }
            }
        }
    }
    if (!window) {
        for (UIScene *scene in [UIApplication sharedApplication].connectedScenes) {
            if ([scene isKindOfClass:[UIWindowScene class]]) {
                window = ((UIWindowScene *)scene).windows.firstObject;
                break;
            }
        }
    }
    UIViewController *vc = window.rootViewController;
    while (vc.presentedViewController && !vc.presentedViewController.isBeingDismissed) {
        vc = vc.presentedViewController;
    }
    if ([vc isKindOfClass:[UINavigationController class]]) {
        UINavigationController *nav = (UINavigationController *)vc;
        return nav.visibleViewController ?: nav;
    }
    if ([vc isKindOfClass:[UITabBarController class]]) {
        UITabBarController *tab = (UITabBarController *)vc;
        UIViewController *selected = tab.selectedViewController;
        if ([selected isKindOfClass:[UINavigationController class]]) {
            return ((UINavigationController *)selected).visibleViewController ?: selected;
        }
        return selected ?: vc;
    }
    return vc ?: [[UIViewController alloc] init];
}

+ (void)showAlertFrom:(UIViewController *)vc title:(NSString *)title message:(NSString *)message {
    UIViewController *host = vc ?: [self topViewController];
    UIAlertController *alert = [UIAlertController alertControllerWithTitle:title message:message preferredStyle:UIAlertControllerStyleAlert];
    [alert addAction:[UIAlertAction actionWithTitle:@"好的" style:UIAlertActionStyleDefault handler:nil]];
    dispatch_async(dispatch_get_main_queue(), ^{
        [host presentViewController:alert animated:YES completion:nil];
    });
}

+ (UILabel *)labelWithText:(NSString *)text font:(UIFont *)font color:(UIColor *)color {
    UILabel *label = [[UILabel alloc] init];
    label.text = text;
    label.font = font;
    label.textColor = color;
    label.numberOfLines = 0;
    return label;
}

+ (UIButton *)buttonWithTitle:(NSString *)title style:(NSString *)style {
    UIButton *button = [UIButton buttonWithType:UIButtonTypeSystem];
    [button setTitle:title forState:UIControlStateNormal];
    button.titleLabel.font = [UIFont systemFontOfSize:14 weight:UIFontWeightSemibold];
    button.layer.cornerRadius = 8;
    button.contentEdgeInsets = UIEdgeInsetsMake(8, 12, 8, 12);

    if ([style isEqualToString:@"primary"]) {
        [button setTitleColor:UIColor.whiteColor forState:UIControlStateNormal];
        button.backgroundColor = FFHexColor(0x6366f1);
    } else if ([style isEqualToString:@"danger"]) {
        [button setTitleColor:FFHexColor(0xfca5a5) forState:UIControlStateNormal];
        button.backgroundColor = [FFHexColor(0xef4444) colorWithAlphaComponent:0.14];
        button.layer.borderWidth = 1;
        button.layer.borderColor = [FFHexColor(0xef4444) colorWithAlphaComponent:0.4].CGColor;
    } else if ([style isEqualToString:@"ghost"]) {
        [button setTitleColor:FFHexColor(0x94a3b8) forState:UIControlStateNormal];
        button.backgroundColor = UIColor.clearColor;
        button.layer.borderWidth = 1;
        button.layer.borderColor = FFHexColor(0x1e2a44).CGColor;
    } else {
        [button setTitleColor:FFHexColor(0xe2e8f0) forState:UIControlStateNormal];
        button.backgroundColor = FFHexColor(0x1b2742);
        button.layer.borderWidth = 1;
        button.layer.borderColor = FFHexColor(0x2c3c5e).CGColor;
    }
    return button;
}

+ (UITextField *)textFieldWithPlaceholder:(NSString *)placeholder {
    UITextField *field = [[UITextField alloc] init];
    field.placeholder = placeholder;
    field.textColor = FFHexColor(0xe2e8f0);
    field.backgroundColor = FFHexColor(0x0a1120);
    field.layer.cornerRadius = 8;
    field.layer.borderWidth = 1;
    field.layer.borderColor = FFHexColor(0x1e2a44).CGColor;
    field.font = [UIFont systemFontOfSize:14];
    field.autocapitalizationType = UITextAutocapitalizationTypeNone;
    field.autocorrectionType = UITextAutocorrectionTypeNo;
    field.leftView = [[UIView alloc] initWithFrame:CGRectMake(0, 0, 10, 10)];
    field.leftViewMode = UITextFieldViewModeAlways;
    field.rightView = [[UIView alloc] initWithFrame:CGRectMake(0, 0, 10, 10)];
    field.rightViewMode = UITextFieldViewModeAlways;
    return field;
}

@end
