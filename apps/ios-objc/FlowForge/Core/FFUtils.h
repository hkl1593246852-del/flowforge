#import <UIKit/UIKit.h>

NS_ASSUME_NONNULL_BEGIN

NSString *FFStr(id _Nullable value);
NSDictionary *FFDict(id _Nullable value);
NSArray *FFArr(id _Nullable value);
NSString *FFNewId(NSString *prefix);
NSString *FFJSONString(id _Nullable obj);
id _Nullable FFJSONParse(NSString *string, NSError * _Nullable * _Nullable error);
UIColor *FFHexColor(uint32_t hex);
NSString *FFCategoryTitle(NSString *category);
UIColor *FFCategoryColor(NSString *category);
NSString *FFFormatDate(NSString * _Nullable iso);

@interface FFUtils : NSObject

+ (void)applyAppearance;
+ (UIViewController *)topViewController;
+ (void)showAlertFrom:(UIViewController *)vc title:(NSString *)title message:(NSString *)message;
+ (UILabel *)labelWithText:(NSString *)text font:(UIFont *)font color:(UIColor *)color;
+ (UIButton *)buttonWithTitle:(NSString *)title style:(NSString *)style;
+ (UITextField *)textFieldWithPlaceholder:(NSString *)placeholder;

@end

NS_ASSUME_NONNULL_END
