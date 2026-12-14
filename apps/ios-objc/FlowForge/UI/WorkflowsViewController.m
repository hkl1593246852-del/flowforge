#import "WorkflowsViewController.h"
#import "Core/FFAPIClient.h"
#import "Core/FFUtils.h"
#import "EditorViewController.h"
#import "ProfileViewController.h"

@interface WorkflowsViewController () <UITableViewDataSource, UITableViewDelegate>
@property (nonatomic, strong) UITableView *tableView;
@property (nonatomic, strong) NSMutableArray *workflows;
@property (nonatomic, strong) UIRefreshControl *refreshControl;
@property (nonatomic, strong) UIActivityIndicatorView *spinner;
@property (nonatomic, strong) UILabel *emptyLabel;
@property (nonatomic, assign) BOOL loading;
@end

@implementation WorkflowsViewController

- (void)viewDidLoad {
    [super viewDidLoad];
    self.title = @"我的工作流";
    self.view.backgroundColor = FFHexColor(0x070b14);
    self.workflows = [NSMutableArray array];

    self.navigationItem.leftBarButtonItem = [[UIBarButtonItem alloc] initWithTitle:@"我的" style:UIBarButtonItemStylePlain target:self action:@selector(profileTapped)];
    self.navigationItem.rightBarButtonItem = [[UIBarButtonItem alloc] initWithBarButtonSystemItem:UIBarButtonSystemItemAdd target:self action:@selector(createTapped)];

    self.tableView = [[UITableView alloc] initWithFrame:self.view.bounds style:UITableViewStyleInsetGrouped];
    self.tableView.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    self.tableView.dataSource = self;
    self.tableView.delegate = self;
    self.tableView.rowHeight = 76;
    self.tableView.backgroundColor = FFHexColor(0x070b14);
    self.tableView.separatorStyle = UITableViewCellSeparatorStyleNone;
    [self.view addSubview:self.tableView];

    self.refreshControl = [[UIRefreshControl alloc] init];
    [self.refreshControl addTarget:self action:@selector(reloadWorkflows) forControlEvents:UIControlEventValueChanged];
    [self.tableView addSubview:self.refreshControl];

    self.spinner = [[UIActivityIndicatorView alloc] initWithActivityIndicatorStyle:UIActivityIndicatorViewStyleMedium];
    self.spinner.color = FFHexColor(0x94a3b8);
    self.spinner.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:self.spinner];
    [NSLayoutConstraint activateConstraints:@[
        [self.spinner.centerXAnchor constraintEqualToAnchor:self.view.centerXAnchor],
        [self.spinner.centerYAnchor constraintEqualToAnchor:self.view.centerYAnchor]
    ]];

    self.emptyLabel = [FFUtils labelWithText:@"还没有工作流\n点击右上角 + 新建，进入节点画布" font:[UIFont systemFontOfSize:14] color:FFHexColor(0x64748b)];
    self.emptyLabel.textAlignment = NSTextAlignmentCenter;
    self.emptyLabel.translatesAutoresizingMaskIntoConstraints = NO;
    self.emptyLabel.hidden = YES;
    [self.view addSubview:self.emptyLabel];
    [NSLayoutConstraint activateConstraints:@[
        [self.emptyLabel.centerXAnchor constraintEqualToAnchor:self.view.centerXAnchor],
        [self.emptyLabel.centerYAnchor constraintEqualToAnchor:self.view.centerYAnchor constant:-30],
        [self.emptyLabel.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor constant:24],
        [self.emptyLabel.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor constant:-24]
    ]];
}

- (void)viewWillAppear:(BOOL)animated {
    [super viewWillAppear:animated];
    self.navigationController.navigationBarHidden = NO;
    [self reloadWorkflows];
}

- (void)reloadWorkflows {
    if (self.loading) return;
    self.loading = YES;
    [self.spinner startAnimating];
    __weak typeof(self) weakSelf = self;
    [[FFAPIClient shared] listWorkflowsWithCompletion:^(id json, NSError *error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        strongSelf.loading = NO;
        [strongSelf.spinner stopAnimating];
        [strongSelf.refreshControl endRefreshing];
        if (error) {
            [FFUtils showAlertFrom:strongSelf title:@"加载失败" message:error.localizedDescription];
            return;
        }
        NSArray *list = FFArr(FFDict(json)[@"workflows"]);
        [strongSelf.workflows removeAllObjects];
        [strongSelf.workflows addObjectsFromArray:list];
        strongSelf.emptyLabel.hidden = strongSelf.workflows.count > 0;
        [strongSelf.tableView reloadData];
    }];
}

- (void)createTapped {
    __weak typeof(self) weakSelf = self;
    [[FFAPIClient shared] createWorkflowWithTitle:@"未命名工作流" completion:^(id json, NSError *error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        if (error) {
            [FFUtils showAlertFrom:strongSelf title:@"创建失败" message:error.localizedDescription];
            return;
        }
        NSString *workflowId = FFStr(FFDict(json)[@"id"]);
        EditorViewController *editor = [[EditorViewController alloc] initWithWorkflowId:workflowId];
        editor.hidesBottomBarWhenPushed = YES;
        [strongSelf.navigationController pushViewController:editor animated:YES];
    }];
}

- (void)profileTapped {
    ProfileViewController *profile = [[ProfileViewController alloc] init];
    profile.hidesBottomBarWhenPushed = YES;
    [self.navigationController pushViewController:profile animated:YES];
}

- (NSInteger)tableView:(UITableView *)tableView numberOfRowsInSection:(NSInteger)section {
    return self.workflows.count;
}

- (UITableViewCell *)tableView:(UITableView *)tableView cellForRowAtIndexPath:(NSIndexPath *)indexPath {
    static NSString *identifier = @"workflowCell";
    UITableViewCell *cell = [tableView dequeueReusableCellWithIdentifier:identifier];
    if (!cell) {
        cell = [[UITableViewCell alloc] initWithStyle:UITableViewCellStyleSubtitle reuseIdentifier:identifier];
        cell.backgroundColor = FFHexColor(0x0d1424);
        cell.textLabel.textColor = FFHexColor(0xe2e8f0);
        cell.textLabel.font = [UIFont systemFontOfSize:15 weight:UIFontWeightSemibold];
        cell.detailTextLabel.textColor = FFHexColor(0x94a3b8);
        cell.detailTextLabel.font = [UIFont systemFontOfSize:12];
        cell.accessoryType = UITableViewCellAccessoryDisclosureIndicator;
        cell.tintColor = FFHexColor(0x64748b);
        cell.layer.cornerRadius = 10;
        cell.clipsToBounds = YES;
    }
    NSDictionary *wf = self.workflows[indexPath.row];
    NSDictionary *graph = FFDict(wf[@"graph"]);
    NSInteger nodeCount = FFArr(graph[@"nodes"]).count;
    NSInteger edgeCount = FFArr(graph[@"edges"]).count;
    cell.textLabel.text = FFStr(wf[@"title"]).length ? FFStr(wf[@"title"]) : @"未命名工作流";
    cell.detailTextLabel.text = [NSString stringWithFormat:@"%ld 个节点 · %ld 条连线 · %@", (long)nodeCount, (long)edgeCount, FFFormatDate(FFStr(wf[@"updatedAt"]))];
    return cell;
}

- (void)tableView:(UITableView *)tableView didSelectRowAtIndexPath:(NSIndexPath *)indexPath {
    [tableView deselectRowAtIndexPath:indexPath animated:YES];
    NSDictionary *wf = self.workflows[indexPath.row];
    EditorViewController *editor = [[EditorViewController alloc] initWithWorkflowId:FFStr(wf[@"id"])];
    editor.hidesBottomBarWhenPushed = YES;
    [self.navigationController pushViewController:editor animated:YES];
}

- (UISwipeActionsConfiguration *)tableView:(UITableView *)tableView trailingSwipeActionsConfigurationForRowAtIndexPath:(NSIndexPath *)indexPath {
    NSDictionary *wf = self.workflows[indexPath.row];
    __weak typeof(self) weakSelf = self;
    UIContextualAction *delete = [UIContextualAction contextualActionWithStyle:UIContextualActionStyleDestructive title:@"删除" handler:^(UIContextualAction *action, UIView *sourceView, void (^completionHandler)(BOOL)) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        [[FFAPIClient shared] deleteWorkflow:FFStr(wf[@"id"]) completion:^(id json, NSError *error) {
            if (error) {
                [FFUtils showAlertFrom:strongSelf title:@"删除失败" message:error.localizedDescription];
                completionHandler(NO);
            } else {
                completionHandler(YES);
                [strongSelf reloadWorkflows];
            }
        }];
    }];
    UISwipeActionsConfiguration *config = [UISwipeActionsConfiguration configurationWithActions:@[delete]];
    config.performsFirstActionWithFullSwipe = NO;
    return config;
}

@end
