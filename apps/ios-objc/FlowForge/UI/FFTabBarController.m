#import "FFTabBarController.h"
#import "WorkflowsViewController.h"
#import "MarketViewController.h"
#import "CustomNodesViewController.h"
#import "Core/FFUtils.h"

@implementation FFTabBarController

- (void)viewDidLoad {
    [super viewDidLoad];
    self.overrideUserInterfaceStyle = UIUserInterfaceStyleDark;
    self.view.backgroundColor = FFHexColor(0x070b14);

    WorkflowsViewController *workflows = [[WorkflowsViewController alloc] init];
    UINavigationController *nav1 = [[UINavigationController alloc] initWithRootViewController:workflows];
    nav1.tabBarItem = [[UITabBarItem alloc] initWithTitle:@"工作流" image:[UIImage systemImageNamed:@"square.grid.2x2"] tag:0];

    MarketViewController *market = [[MarketViewController alloc] init];
    UINavigationController *nav2 = [[UINavigationController alloc] initWithRootViewController:market];
    nav2.tabBarItem = [[UITabBarItem alloc] initWithTitle:@"市场" image:[UIImage systemImageNamed:@"bag"] tag:1];

    CustomNodesViewController *nodes = [[CustomNodesViewController alloc] init];
    UINavigationController *nav3 = [[UINavigationController alloc] initWithRootViewController:nodes];
    nav3.tabBarItem = [[UITabBarItem alloc] initWithTitle:@"节点" image:[UIImage systemImageNamed:@"puzzlepiece.extension"] tag:2];

    self.viewControllers = @[nav1, nav2, nav3];
}

@end
