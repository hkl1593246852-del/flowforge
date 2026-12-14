#import "MarketViewController.h"
#import "AppRunViewController.h"
#import "Core/FFAPIClient.h"
#import "Core/FFUtils.h"

@interface MarketViewController () <UITableViewDataSource, UITableViewDelegate, UITextFieldDelegate>
@property (nonatomic, strong) UITableView *tableView;
@property (nonatomic, strong) NSMutableArray *apps;
@property (nonatomic, strong) UITextField *searchField;
@property (nonatomic, strong) UISegmentedControl *categoryControl;
@property (nonatomic, strong) UIRefreshControl *refreshControl;
@property (nonatomic, strong) UIActivityIndicatorView *spinner;
@property (nonatomic, strong) UILabel *emptyLabel;
@property (nonatomic, copy) NSArray *categories;
@property (nonatomic, assign) BOOL loading;
@end

@implementation MarketViewController

- (void)viewDidLoad {
    [super viewDidLoad];
    self.title = @"应用市场";
    self.view.backgroundColor = FFHexColor(0x070b14);
    self.apps = [NSMutableArray array];
    self.categories = @[@"全部", @"文本", @"图像", @"视频", @"综合", @"其他"];

    UIView *controls = [[UIView alloc] init];
    controls.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:controls];

    self.searchField = [FFUtils textFieldWithPlaceholder:@"搜索应用标题或描述…"];
    self.searchField.delegate = self;
    self.searchField.returnKeyType = UIReturnKeySearch;
    self.searchField.translatesAutoresizingMaskIntoConstraints = NO;
    [controls addSubview:self.searchField];

    UIButton *searchBtn = [FFUtils buttonWithTitle:@"搜索" style:@"secondary"];
    [searchBtn addTarget:self action:@selector(searchTapped) forControlEvents:UIControlEventTouchUpInside];
    searchBtn.translatesAutoresizingMaskIntoConstraints = NO;
    [controls addSubview:searchBtn];

    self.categoryControl = [[UISegmentedControl alloc] initWithItems:self.categories];
    self.categoryControl.selectedSegmentIndex = 0;
    self.categoryControl.translatesAutoresizingMaskIntoConstraints = NO;
    [self.categoryControl addTarget:self action:@selector(searchTapped) forControlEvents:UIControlEventValueChanged];
    [controls addSubview:self.categoryControl];

    [NSLayoutConstraint activateConstraints:@[
        [controls.topAnchor constraintEqualToAnchor:self.view.safeAreaLayoutGuide.topAnchor],
        [controls.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor],
        [controls.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor],
        [controls.heightAnchor constraintEqualToConstant:100],
        [self.searchField.topAnchor constraintEqualToAnchor:controls.topAnchor constant:10],
        [self.searchField.leadingAnchor constraintEqualToAnchor:controls.leadingAnchor constant:16],
        [self.searchField.heightAnchor constraintEqualToConstant:40],
        [searchBtn.leadingAnchor constraintEqualToAnchor:self.searchField.trailingAnchor constant:8],
        [searchBtn.trailingAnchor constraintEqualToAnchor:controls.trailingAnchor constant:-16],
        [searchBtn.centerYAnchor constraintEqualToAnchor:self.searchField.centerYAnchor],
        [searchBtn.widthAnchor constraintEqualToConstant:64],
        [self.categoryControl.topAnchor constraintEqualToAnchor:self.searchField.bottomAnchor constant:10],
        [self.categoryControl.leadingAnchor constraintEqualToAnchor:controls.leadingAnchor constant:16],
        [self.categoryControl.trailingAnchor constraintEqualToAnchor:controls.trailingAnchor constant:-16]
    ]];

    self.tableView = [[UITableView alloc] initWithFrame:CGRectZero style:UITableViewStylePlain];
    self.tableView.translatesAutoresizingMaskIntoConstraints = NO;
    self.tableView.dataSource = self;
    self.tableView.delegate = self;
    self.tableView.rowHeight = 86;
    self.tableView.backgroundColor = FFHexColor(0x070b14);
    self.tableView.separatorStyle = UITableViewCellSeparatorStyleNone;
    [self.view addSubview:self.tableView];
    [NSLayoutConstraint activateConstraints:@[
        [self.tableView.topAnchor constraintEqualToAnchor:controls.bottomAnchor],
        [self.tableView.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor],
        [self.tableView.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor],
        [self.tableView.bottomAnchor constraintEqualToAnchor:self.view.bottomAnchor]
    ]];

    self.refreshControl = [[UIRefreshControl alloc] init];
    [self.refreshControl addTarget:self action:@selector(loadApps) forControlEvents:UIControlEventValueChanged];
    [self.tableView addSubview:self.refreshControl];

    self.spinner = [[UIActivityIndicatorView alloc] initWithActivityIndicatorStyle:UIActivityIndicatorViewStyleMedium];
    self.spinner.color = FFHexColor(0x94a3b8);
    self.spinner.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:self.spinner];
    [NSLayoutConstraint activateConstraints:@[
        [self.spinner.centerXAnchor constraintEqualToAnchor:self.view.centerXAnchor],
        [self.spinner.centerYAnchor constraintEqualToAnchor:self.view.centerYAnchor]
    ]];

    self.emptyLabel = [FFUtils labelWithText:@"暂无公开应用\n在画布编辑器完成工作流并点击「发布为应用」，它就会出现在这里" font:[UIFont systemFontOfSize:14] color:FFHexColor(0x64748b)];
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
    [self loadApps];
}

- (void)searchTapped {
    [self loadApps];
}

- (BOOL)textFieldShouldReturn:(UITextField *)textField {
    [textField resignFirstResponder];
    [self loadApps];
    return YES;
}

- (void)loadApps {
    if (self.loading) return;
    self.loading = YES;
    [self.spinner startAnimating];
    NSString *query = [self.searchField.text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
    NSInteger idx = self.categoryControl.selectedSegmentIndex;
    NSString *category = (idx > 0 && idx < (NSInteger)self.categories.count) ? self.categories[idx] : nil;
    __weak typeof(self) weakSelf = self;
    [[FFAPIClient shared] listAppsWithQuery:query category:category completion:^(id json, NSError *error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        strongSelf.loading = NO;
        [strongSelf.spinner stopAnimating];
        [strongSelf.refreshControl endRefreshing];
        if (error) {
            [FFUtils showAlertFrom:strongSelf title:@"加载失败" message:error.localizedDescription];
            return;
        }
        NSArray *apps = FFArr(FFDict(json)[@"apps"]);
        [strongSelf.apps removeAllObjects];
        [strongSelf.apps addObjectsFromArray:apps];
        strongSelf.emptyLabel.hidden = strongSelf.apps.count > 0;
        [strongSelf.tableView reloadData];
    }];
}

- (NSInteger)tableView:(UITableView *)tableView numberOfRowsInSection:(NSInteger)section {
    return self.apps.count;
}

- (UITableViewCell *)tableView:(UITableView *)tableView cellForRowAtIndexPath:(NSIndexPath *)indexPath {
    static NSString *identifier = @"appCell";
    UITableViewCell *cell = [tableView dequeueReusableCellWithIdentifier:identifier];
    if (!cell) {
        cell = [[UITableViewCell alloc] initWithStyle:UITableViewCellStyleSubtitle reuseIdentifier:identifier];
        cell.backgroundColor = FFHexColor(0x0d1424);
        cell.textLabel.textColor = FFHexColor(0xe2e8f0);
        cell.textLabel.font = [UIFont systemFontOfSize:15 weight:UIFontWeightSemibold];
        cell.detailTextLabel.textColor = FFHexColor(0x94a3b8);
        cell.detailTextLabel.numberOfLines = 2;
        cell.detailTextLabel.font = [UIFont systemFontOfSize:12];
        cell.accessoryType = UITableViewCellAccessoryDisclosureIndicator;
        cell.tintColor = FFHexColor(0x64748b);
        cell.layer.cornerRadius = 10;
        cell.clipsToBounds = YES;
    }
    NSDictionary *app = self.apps[indexPath.row];
    cell.textLabel.text = FFStr(app[@"title"]);
    NSString *desc = FFStr(app[@"description"]);
    if (desc.length == 0) desc = @"暂无描述";
    NSString *category = FFStr(app[@"category"]);
    NSInteger runCount = [app[@"runCount"] integerValue];
    NSString *line2 = category.length ? [NSString stringWithFormat:@"%@ · %ld 次运行", category, (long)runCount] : [NSString stringWithFormat:@"%ld 次运行", (long)runCount];
    cell.detailTextLabel.text = [NSString stringWithFormat:@"%@\n%@", desc, line2];
    cell.imageView.image = [UIImage systemImageNamed:@"rocket"];
    cell.imageView.tintColor = FFHexColor(0x818cf8);
    return cell;
}

- (void)tableView:(UITableView *)tableView didSelectRowAtIndexPath:(NSIndexPath *)indexPath {
    [tableView deselectRowAtIndexPath:indexPath animated:YES];
    NSDictionary *app = self.apps[indexPath.row];
    AppRunViewController *vc = [[AppRunViewController alloc] initWithSlug:FFStr(app[@"slug"])];
    [self.navigationController pushViewController:vc animated:YES];
}

@end
