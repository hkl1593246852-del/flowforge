#import "NodeLibraryViewController.h"
#import "Core/FFUtils.h"

@interface NodeLibraryViewController () <UITableViewDataSource, UITableViewDelegate>
@property (nonatomic, copy) NSArray *definitions;
@property (nonatomic, copy) void (^onSelect)(NSDictionary *definition);
@property (nonatomic, strong) UITableView *tableView;
@property (nonatomic, strong) NSArray *categories;
@property (nonatomic, strong) NSDictionary *byCategory;
@end

@implementation NodeLibraryViewController

- (instancetype)initWithDefinitions:(NSArray *)definitions onSelect:(void (^)(NSDictionary *))onSelect {
    self = [super initWithNibName:nil bundle:nil];
    if (self) {
        _definitions = definitions ?: @[];
        _onSelect = [onSelect copy];
    }
    return self;
}

- (void)viewDidLoad {
    [super viewDidLoad];
    self.title = @"节点库";
    self.view.backgroundColor = FFHexColor(0x070b14);
    self.navigationItem.leftBarButtonItem = [[UIBarButtonItem alloc] initWithTitle:@"关闭" style:UIBarButtonItemStylePlain target:self action:@selector(closeTapped)];

    NSArray *order = @[@"input", @"llm", @"image", @"video", @"transform", @"output"];
    NSMutableDictionary *grouped = [NSMutableDictionary dictionary];
    for (NSDictionary *def in self.definitions) {
        if (![def isKindOfClass:[NSDictionary class]]) continue;
        NSString *category = FFStr(def[@"category"]);
        if (category.length == 0) category = @"output";
        NSMutableArray *list = grouped[category];
        if (!list) {
            list = [NSMutableArray array];
            grouped[category] = list;
        }
        [list addObject:def];
    }
    NSMutableArray *cats = [NSMutableArray array];
    for (NSString *c in order) {
        if (grouped[c]) [cats addObject:c];
    }
    for (NSString *c in grouped) {
        if (![cats containsObject:c]) [cats addObject:c];
    }
    self.categories = cats;
    self.byCategory = grouped;

    self.tableView = [[UITableView alloc] initWithFrame:self.view.bounds style:UITableViewStyleInsetGrouped];
    self.tableView.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    self.tableView.dataSource = self;
    self.tableView.delegate = self;
    self.tableView.rowHeight = 64;
    self.tableView.backgroundColor = FFHexColor(0x070b14);
    [self.view addSubview:self.tableView];
}

- (void)closeTapped {
    [self dismissViewControllerAnimated:YES completion:nil];
}

- (NSInteger)numberOfSectionsInTableView:(UITableView *)tableView {
    return self.categories.count;
}

- (NSString *)tableView:(UITableView *)tableView titleForHeaderInSection:(NSInteger)section {
    return FFCategoryTitle(self.categories[section]);
}

- (NSInteger)tableView:(UITableView *)tableView numberOfRowsInSection:(NSInteger)section {
    NSString *category = self.categories[section];
    return [self.byCategory[category] count];
}

- (UITableViewCell *)tableView:(UITableView *)tableView cellForRowAtIndexPath:(NSIndexPath *)indexPath {
    static NSString *identifier = @"nodeDefCell";
    UITableViewCell *cell = [tableView dequeueReusableCellWithIdentifier:identifier];
    if (!cell) {
        cell = [[UITableViewCell alloc] initWithStyle:UITableViewCellStyleSubtitle reuseIdentifier:identifier];
        cell.backgroundColor = FFHexColor(0x0d1424);
        cell.textLabel.textColor = FFHexColor(0xe2e8f0);
        cell.detailTextLabel.textColor = FFHexColor(0x94a3b8);
        cell.accessoryType = UITableViewCellAccessoryNone;
    }
    NSString *category = self.categories[indexPath.section];
    NSDictionary *def = self.byCategory[category][indexPath.row];
    cell.textLabel.text = FFStr(def[@"title"]);
    NSString *desc = FFStr(def[@"description"]);
    NSInteger inCount = FFArr(def[@"inputs"]).count;
    NSInteger outCount = FFArr(def[@"outputs"]).count;
    cell.detailTextLabel.text = desc.length ? [NSString stringWithFormat:@"%@ · %ld 入 / %ld 出", desc, (long)inCount, (long)outCount] : [NSString stringWithFormat:@"%ld 入 / %ld 出", (long)inCount, (long)outCount];
    cell.detailTextLabel.numberOfLines = 2;
    cell.imageView.image = [UIImage systemImageNamed:@"puzzlepiece"];
    cell.imageView.tintColor = FFCategoryColor(category);
    return cell;
}

- (void)tableView:(UITableView *)tableView didSelectRowAtIndexPath:(NSIndexPath *)indexPath {
    [tableView deselectRowAtIndexPath:indexPath animated:YES];
    NSString *category = self.categories[indexPath.section];
    NSDictionary *def = self.byCategory[category][indexPath.row];
    void (^callback)(NSDictionary *) = self.onSelect;
    [self dismissViewControllerAnimated:YES completion:^{
        if (callback) callback(def);
    }];
}

@end
