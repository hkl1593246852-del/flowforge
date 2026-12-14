#import "SceneDelegate.h"
#import "Core/FFSession.h"
#import "Core/FFUtils.h"
#import "UI/LoginViewController.h"
#import "UI/FFTabBarController.h"

@implementation SceneDelegate

- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session options:(UISceneConnectionOptions *)connectionOptions {
    if (![scene isKindOfClass:[UIWindowScene class]]) return;
    self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
    self.window.backgroundColor = FFHexColor(0x070b14);
    self.window.overrideUserInterfaceStyle = UIUserInterfaceStyleDark;
    self.window.tintColor = FFHexColor(0x6366f1);
    [self showRoot];
    [self.window makeKeyAndVisible];
}

- (void)showRoot {
    UIViewController *root;
    if ([[FFSession shared] isLoggedIn]) {
        root = [[FFTabBarController alloc] init];
    } else {
        LoginViewController *login = [[LoginViewController alloc] init];
        UINavigationController *nav = [[UINavigationController alloc] initWithRootViewController:login];
        nav.navigationBarHidden = YES;
        root = nav;
    }
    self.window.rootViewController = root;
}

+ (void)reloadRootViewController {
    UIWindowScene *windowScene = nil;
    for (UIScene *scene in [UIApplication sharedApplication].connectedScenes) {
        if ([scene isKindOfClass:[UIWindowScene class]]) {
            windowScene = (UIWindowScene *)scene;
            break;
        }
    }
    SceneDelegate *delegate = (SceneDelegate *)windowScene.delegate;
    if ([delegate isKindOfClass:[SceneDelegate class]]) {
        [delegate showRoot];
    }
}

@end
