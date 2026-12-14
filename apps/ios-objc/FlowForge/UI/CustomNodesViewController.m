#import "CustomNodesViewController.h"
#import "NodePackageFormViewController.h"
#import "Core/FFAPIClient.h"
#import "Core/FFUtils.h"

@interface CustomNodesViewController () <UITableViewDataSource, UITableViewDelegate>
@property (nonatomic, strong) UITableView *tableView;
@property (nonatomic, strong) NSMutableArray *packages;
@property (nonatomic, strong) UIRefreshControl *refreshControl;
@property (nonatomic, strong) UIActivityIndicatorView *spinner;
@property (nonatomic, strong) UILabel *emptyLabel;
@property (nonatomic, assign) BOOL loading;
@end

@implementation CustomNodesViewController

- (void)viewDidLoad {
    [super viewDidLoad];
    self.title = @"自定义节点";
    self.view.backgroundColor = FFHexColor(0x070b14);
    self.packages = [NSMutableArray array];

    self.navigationItem.rightBarButtonItem = [[UIBarButtonItem alloc] initWithBarButtonSystemItem:UIBarButtonSystemItemAdd target:self action:@selector(addTapped)];

    self.tableView = [[UITableView alloc] initWithFrame:self.view.bounds style:UITableViewStyleInsetGrouped];
    self.tableView.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    self.tableView.dataSource = self;
    self.tableView.delegate = self;
    self.tableView.rowHeight = 88;
    self.tableView.backgroundColor = FFHexColor(0x070b14);
    self.tableView.separatorStyle = UITableViewCellSeparatorStyleNone;
    [self.view addSubview:self.tableView];

    self.refreshControl = [[UIRefreshControl alloc] init];
    [self.refreshControl addTarget:self action:@selector(loadPackages) forControlEvents:UIControlEventValueChanged];
    [self.tableView addSubview:self.refreshControl];

    self.spinner = [[UIActivityIndicatorView alloc] initWithActivityIndicatorStyle:UIActivityIndicatorViewStyleMedium];
    self.spinner.color = FFHexColor(0x94a3b8);
    self.spinner.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:self.spinner];
    [NSLayoutConstraint activateConstraints:@[
        [self.spinner.centerXAnchor constraintEqualToAnchor:self.view.centerXAnchor],
        [self.spinner.centerYAnchor constraintEqualToAnchor:self.view.centerYAnchor]
    ]];

    self.emptyLabel = [FFUtils labelWithText:@"还没有节点包\n点击右上角 + 创建声明式 HTTP 自定义节点" font:[UIFont systemFontOfSize:14] color:FFHexColor(0x64748b)];
    self.emptyLabel.textAlignment = NSTextAlignmentCenter;
    self.emptyLabel.numberOfLines = 0;
    self.emptyLabel.translatesAutoresizingMaskIntoConstraints = NO;
    self.emptyLabel.hidden = YES;
    [self.view addSubview:self.emptyLabel];
    [NSLayoutConstraint activateConstraints:@[
        [self.emptyLabel.centerXAnchor constraintEqualToAnchor:self.view.centerXAnchor],
        [self.emptyLabel.centerYAnchor constraintEqualToAnchor:self.view.centerYAnchor constant:-40],
        [self.emptyLabel.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor constant:24],
        [self.emptyLabel.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor constant:-24]
    ]];
}

- (void)viewWillAppear:(BOOL)animated {
    [super viewWillAppear:animated];
    self.navigationController.navigationBarHidden = NO;
    [self loadPackages];
}

- (void)loadPackages {
    if (self.loading) return;
    self.loading = YES;
    [self.spinner startAnimating];
    __weak typeof(self) weakSelf = self;
    [[FFAPIClient shared] listNodePackagesWithCompletion:^(id json, NSError *error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        strongSelf.loading = NO;
        [strongSelf.spinner stopAnimating];
        [strongSelf.refreshControl endRefreshing];
        if (error) {
            [FFUtils showAlertFrom:strongSelf title:@"加载失败" message:error.localizedDescription];
            return;
        }
        NSArray *packages = FFArr(FFDict(json)[@"packages"]);
        [strongSelf.packages removeAllObjects];
        [strongSelf.packages addObjectsFromArray:packages];
        strongSelf.emptyLabel.hidden = strongSelf.packages.count > 0;
        [strongSelf.tableView reloadData];
    }];
}

- (void)addTapped {
    NodePackageFormViewController *form = [[NodePackageFormViewController alloc] init];
    __weak typeof(self) weakSelf = self;
    form.onCreated = ^{
        __strong typeof(weakSelf) strongSelf = weakSelf;
        [strongSelf loadPackages];
    };
    [self.navigationController pushViewController:form animated:YES];
}

- (NSString *)statusTitle:(NSString *)status {
    NSDictionary *map = @{
        @"draft": @"草稿",
        @"pending_review": @"待审核",
        @"published": @"已发布",
        @"disabled": @"已停用"
    };
    return map[status] ?: status;
}

- (NSInteger)tableView:(UITableView *)tableView numberOfRowsInSection:(NSInteger)section {
    return self.packages.count;
}

- (UITableViewCell *)tableView:(UITableView *)tableView cellForRowAtIndexPath:(NSIndexPath *)indexPath {
    static NSString *identifier = @"packageCell";
    UITableViewCell *cell = [tableView dequeueReusableCellWithIdentifier:identifier];
    if (!cell) {
        cell = [[UITableViewCell alloc] initWithStyle:UITableViewCellStyleSubtitle reuseIdentifier:identifier];
        cell.backgroundColor = FFHexColor(0x0d1424);
        cell.textLabel.textColor = FFHexColor(0xe2e8f0);
        cell.textLabel.font = [UIFont systemFontOfSize:15 weight:UIFontWeightSemibold];
        cell.detailTextLabel.textColor = FFHexColor(0x94a3b8);
        cell.detailTextLabel.numberOfLines = 2;
        cell.detailTextLabel.font = [UIFont systemFontOfSize:12];
        cell.accessoryType = UITableViewCellAccessoryDetailButton;
        cell.tintColor = FFHexColor(0x818cf8);
        cell.layer.cornerRadius = 10;
        cell.clipsToBounds = YES;
        cell.imageView.image = [UIImage systemImageNamed:@"puzzlepiece.extension"];
        cell.imageView.tintColor = FFHexColor(0x818cf8);
    }
    NSDictionary *pkg = self.packages[indexPath.row];
    NSString *name = FFStr(pkg[@"name"]);
    NSString *version = FFStr(pkg[@"version"]);
    cell.textLabel.text = [NSString stringWithFormat:@"%@  v%@", name, version];
    NSString *desc = FFStr(pkg[@"description"]);
    NSDictionary *manifest = FFDict(pkg[@"manifest"]);
    NSInteger nodeCount = [manifest[@"nodeCount"] integerValue];
    NSString *status = [self statusTitle:FFStr(pkg[@"status"])];
    NSMutableArray *lines = [NSMutableArray array];
    if (desc.length) [lines addObject:desc];
    [lines addObject:[NSString stringWithFormat:@"状态：%@ · 包含 %ld 个节点 · 点击可发布/停用/删除", status, (long)nodeCount]];
    cell.detailTextLabel.text = [lines componentsJoinedByString:@"\n"];
    return cell;
}

- (void)tableView:(UITableView *)tableView didSelectRowAtIndexPath:(NSIndexPath *)indexPath {
    [tableView deselectRowAtIndexPath:indexPath animated:YES];
    NSDictionary *pkg = self.packages[indexPath.row];
    NSString *packageId = FFStr(pkg[@"id"]);
    NSString *name = FFStr(pkg[@"name"]);
    NSString *status = FFStr(pkg[@"status"]);
    UIAlertController *sheet = [UIAlertController alertControllerWithTitle:name message:@"选择操作" preferredStyle:UIAlertControllerStyleActionSheet];
    __weak typeof(self) weakSelf = self;
    if (![status isEqualToString:@"published"]) {
        [sheet addAction:[UIAlertAction actionWithTitle:@"发布（节点加入节点库）" style:UIAlertActionStyleDefault handler:^(UIAlertAction *action) {
            __strong typeof(weakSelf) strongSelf = weakSelf;
            [[FFAPIClient shared] publishNodePackage:packageId completion:^(id json, NSError *error) {
                if (error) [FFUtils showAlertFrom:strongSelf title:@"发布失败" message:error.localizedDescription];
                else [strongSelf loadPackages];
            }];
        }]];
    } else {
        [sheet addAction:[UIAlertAction actionWithTitle:@"停用" style:UIAlertActionStyleDefault handler:^(UIAlertAction *action) {
            __strong typeof(weakSelf) strongSelf = weakSelf;
            [[FFAPIClient shared] disableNodePackage:packageId completion:^(id json, NSError *error) {
                if (error) [FFUtils showAlertFrom:strongSelf title:@"停用失败" message:error.localizedDescription];
                else [strongSelf loadPackages];
            }];
        }]];
    }
    [sheet addAction:[UIAlertAction actionWithTitle:@"删除" style:UIAlertActionStyleDestructive handler:^(UIAlertAction *action) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        [[FFAPIClient shared] deleteNodePackage:packageId completion:^(id json, NSError *error) {
            if (error) [FFUtils showAlertFrom:strongSelf title:@"删除失败" message:error.localizedDescription];
            else [strongSelf loadPackages];
        }];
    }]];
    [sheet addAction:[UIAlertAction actionWithTitle:@"取消" style:UIAlertActionStyleCancel handler:nil]];
    UITableViewCell *cell = [tableView cellForRowAtIndexPath:indexPath];
    if (sheet.popoverPresentationController) {
        sheet.popoverPresentationController.sourceView = cell;
        sheet.popoverPresentationController.sourceRect = cell.bounds;
    }
    [self presentViewController:sheet animated:YES completion:nil];
}

@end
