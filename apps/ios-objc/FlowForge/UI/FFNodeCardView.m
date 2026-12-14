#import "FFNodeCardView.h"
#import "Core/FFUtils.h"

static const CGFloat kHeaderHeight = 34.0;
static const CGFloat kBodyPadding = 8.0;
static const CGFloat kRowHeight = 24.0;
static const CGFloat kCardWidth = 220.0;
static const CGFloat kPortSize = 16.0;

@interface FFNodeCardView ()
@property (nonatomic, copy) NSString *nodeId;
@property (nonatomic, copy) NSString *definitionId;
@property (nonatomic, strong) NSDictionary *inputButtons;
@property (nonatomic, strong) NSDictionary *outputButtons;
@property (nonatomic, strong) UILabel *titleLabel;
@property (nonatomic, strong) UILabel *statusLabel;
@property (nonatomic, strong) UIView *headerView;
@property (nonatomic, strong) NSDictionary *definition;
@property (nonatomic, copy) NSString *status;
@end

@implementation FFNodeCardView

+ (CGFloat)cardWidth {
    return kCardWidth;
}

+ (CGFloat)cardHeightForDefinition:(NSDictionary *)definition {
    NSInteger inCount = FFArr(definition[@"inputs"]).count;
    NSInteger outCount = FFArr(definition[@"outputs"]).count;
    NSInteger rows = MAX(MAX(inCount, outCount), 1);
    return kHeaderHeight + kBodyPadding * 2 + rows * kRowHeight;
}

- (instancetype)initWithNode:(NSDictionary *)node definition:(NSDictionary *)definition {
    CGFloat height = [FFNodeCardView cardHeightForDefinition:definition];
    self = [super initWithFrame:CGRectMake(0, 0, kCardWidth, height)];
    if (self) {
        _nodeId = FFStr(node[@"id"]);
        _definitionId = FFStr(node[@"definitionId"]);
        _definition = definition;
        _inputButtons = @{};
        _outputButtons = @{};

        self.backgroundColor = FFHexColor(0x101a2e);
        self.layer.cornerRadius = 10;
        self.layer.borderWidth = 1.5;
        self.layer.borderColor = FFHexColor(0x2b3a59).CGColor;
        self.clipsToBounds = NO;

        _headerView = [[UIView alloc] initWithFrame:CGRectMake(0, 0, kCardWidth, kHeaderHeight)];
        _headerView.backgroundColor = FFHexColor(0x15213a);
        _headerView.layer.cornerRadius = 10;
        _headerView.layer.maskedCorners = kCALayerMinXMinYCorner | kCALayerMaxXMinYCorner;
        _headerView.clipsToBounds = YES;
        [self addSubview:_headerView];

        NSString *category = FFStr(definition[@"category"]);
        UIView *dot = [[UIView alloc] initWithFrame:CGRectMake(10, (kHeaderHeight - 8) / 2.0, 8, 8)];
        dot.backgroundColor = FFCategoryColor(category);
        dot.layer.cornerRadius = 4;
        [_headerView addSubview:dot];

        _titleLabel = [[UILabel alloc] initWithFrame:CGRectMake(24, 0, kCardWidth - 84, kHeaderHeight)];
        _titleLabel.font = [UIFont systemFontOfSize:12.5 weight:UIFontWeightSemibold];
        _titleLabel.textColor = FFHexColor(0xe2e8f0);
        NSString *label = FFStr(node[@"label"]);
        _titleLabel.text = label.length ? label : FFStr(definition[@"title"]);
        _titleLabel.lineBreakMode = NSLineBreakByTruncatingTail;
        [_headerView addSubview:_titleLabel];

        _statusLabel = [[UILabel alloc] initWithFrame:CGRectMake(kCardWidth - 62, 0, 52, kHeaderHeight)];
        _statusLabel.font = [UIFont systemFontOfSize:10 weight:UIFontWeightMedium];
        _statusLabel.textColor = FFHexColor(0x94a3b8);
        _statusLabel.textAlignment = NSTextAlignmentRight;
        _statusLabel.hidden = YES;
        [_headerView addSubview:_statusLabel];

        NSMutableDictionary *inBtns = [NSMutableDictionary dictionary];
        NSMutableDictionary *outBtns = [NSMutableDictionary dictionary];
        NSArray *inputs = FFArr(definition[@"inputs"]);
        NSArray *outputs = FFArr(definition[@"outputs"]);

        for (NSInteger i = 0; i < inputs.count; i++) {
            NSDictionary *port = inputs[i];
            NSString *name = FFStr(port[@"name"]);
            CGFloat rowTop = kHeaderHeight + kBodyPadding + i * kRowHeight;
            NSString *title = FFStr(port[@"title"]);
            if (title.length == 0) title = name;
            if ([port[@"required"] boolValue]) title = [title stringByAppendingString:@" *"];
            UILabel *label = [[UILabel alloc] initWithFrame:CGRectMake(12, rowTop, 92, kRowHeight)];
            label.text = title;
            label.font = [UIFont systemFontOfSize:11];
            label.textColor = FFHexColor(0xcbd5e1);
            label.lineBreakMode = NSLineBreakByTruncatingTail;
            [self addSubview:label];

            UIButton *btn = [self makePortButton];
            btn.tag = i;
            btn.accessibilityIdentifier = [NSString stringWithFormat:@"in:%@", name];
            btn.frame = CGRectMake(-kPortSize / 2.0, rowTop + kRowHeight / 2.0 - kPortSize / 2.0, kPortSize, kPortSize);
            [btn addTarget:self action:@selector(portButtonTapped:) forControlEvents:UIControlEventTouchUpInside];
            [self addSubview:btn];
            if (name.length) inBtns[name] = btn;
        }

        for (NSInteger i = 0; i < outputs.count; i++) {
            NSDictionary *port = outputs[i];
            NSString *name = FFStr(port[@"name"]);
            CGFloat rowTop = kHeaderHeight + kBodyPadding + i * kRowHeight;
            NSString *title = FFStr(port[@"title"]);
            if (title.length == 0) title = name;
            UILabel *label = [[UILabel alloc] initWithFrame:CGRectMake(kCardWidth - 104, rowTop, 92, kRowHeight)];
            label.text = title;
            label.font = [UIFont systemFontOfSize:11];
            label.textColor = FFHexColor(0xcbd5e1);
            label.textAlignment = NSTextAlignmentRight;
            label.lineBreakMode = NSLineBreakByTruncatingTail;
            [self addSubview:label];

            UIButton *btn = [self makePortButton];
            btn.tag = i;
            btn.accessibilityIdentifier = [NSString stringWithFormat:@"out:%@", name];
            btn.frame = CGRectMake(kCardWidth - kPortSize / 2.0, rowTop + kRowHeight / 2.0 - kPortSize / 2.0, kPortSize, kPortSize);
            [btn addTarget:self action:@selector(portButtonTapped:) forControlEvents:UIControlEventTouchUpInside];
            [self addSubview:btn];
            if (name.length) outBtns[name] = btn;
        }
        _inputButtons = [inBtns copy];
        _outputButtons = [outBtns copy];

        if (inputs.count == 0 && outputs.count == 0) {
            UILabel *hint = [[UILabel alloc] initWithFrame:CGRectMake(12, kHeaderHeight + kBodyPadding, kCardWidth - 24, kRowHeight)];
            hint.text = @"无端口";
            hint.font = [UIFont systemFontOfSize:11];
            hint.textColor = FFHexColor(0x64748b);
            [self addSubview:hint];
        }
    }
    return self;
}

- (UIButton *)makePortButton {
    UIButton *btn = [UIButton buttonWithType:UIButtonTypeCustom];
    btn.backgroundColor = FFHexColor(0x0b1222);
    btn.layer.cornerRadius = kPortSize / 2.0;
    btn.layer.borderWidth = 2;
    btn.layer.borderColor = FFHexColor(0x818cf8).CGColor;
    return btn;
}

- (BOOL)pointInside:(CGPoint)point withEvent:(UIEvent *)event {
    if ([super pointInside:point withEvent:event]) return YES;
    for (UIButton *btn in self.inputButtons.allValues) {
        if (CGRectContainsPoint(btn.frame, point)) return YES;
    }
    for (UIButton *btn in self.outputButtons.allValues) {
        if (CGRectContainsPoint(btn.frame, point)) return YES;
    }
    return NO;
}

- (void)portButtonTapped:(UIButton *)sender {
    NSString *identifier = sender.accessibilityIdentifier ?: @"";
    NSRange sep = [identifier rangeOfString:@":"];
    if (sep.location == NSNotFound) return;
    BOOL isOutput = [[identifier substringToIndex:sep.location] isEqualToString:@"out"];
    NSString *portName = [identifier substringFromIndex:sep.location + 1];
    if (self.onPortTap) {
        self.onPortTap(self.nodeId, portName, isOutput);
    }
}

- (void)updateTitle:(NSString *)title {
    NSString *fallback = FFStr(self.definition[@"title"]);
    self.titleLabel.text = title.length ? title : fallback;
}

- (void)setStatus:(NSString *)status {
    self.status = status;
    if (status.length == 0) {
        self.statusLabel.hidden = YES;
        self.layer.borderColor = FFHexColor(0x2b3a59).CGColor;
        return;
    }
    self.statusLabel.hidden = NO;
    NSDictionary *labels = @{
        @"pending": @"等待",
        @"running": @"运行中",
        @"succeeded": @"成功",
        @"failed": @"失败",
        @"skipped": @"跳过",
        @"canceled": @"已取消"
    };
    self.statusLabel.text = labels[status] ?: status;
    if ([status isEqualToString:@"running"]) {
        self.statusLabel.textColor = FFHexColor(0xfde047);
        self.layer.borderColor = FFHexColor(0xfacc15).CGColor;
    } else if ([status isEqualToString:@"succeeded"]) {
        self.statusLabel.textColor = FFHexColor(0x86efac);
        self.layer.borderColor = FFHexColor(0x22c55e).CGColor;
    } else if ([status isEqualToString:@"failed"]) {
        self.statusLabel.textColor = FFHexColor(0xfca5a5);
        self.layer.borderColor = FFHexColor(0xef4444).CGColor;
    } else {
        self.statusLabel.textColor = FFHexColor(0x94a3b8);
        self.layer.borderColor = FFHexColor(0x475569).CGColor;
    }
}

- (void)setSelectedAppearance:(BOOL)selected {
    if (selected) {
        self.layer.borderColor = FFHexColor(0x818cf8).CGColor;
        self.layer.borderWidth = 2;
    } else {
        self.layer.borderWidth = 1.5;
        if (self.status.length > 0) {
            NSString *s = self.status;
            [self setStatus:s];
        } else {
            self.layer.borderColor = FFHexColor(0x2b3a59).CGColor;
        }
    }
}

- (void)highlightOutputPort:(NSString *)portName {
    for (NSString *key in self.outputButtons) {
        UIButton *btn = self.outputButtons[key];
        if (portName.length > 0 && [key isEqualToString:portName]) {
            btn.backgroundColor = FFHexColor(0x818cf8);
        } else {
            btn.backgroundColor = FFHexColor(0x0b1222);
        }
    }
}

- (CGPoint)portCenterForPort:(NSString *)portName isOutput:(BOOL)isOutput {
    UIButton *btn = isOutput ? self.outputButtons[portName] : self.inputButtons[portName];
    if (!btn) return self.center;
    CGPoint centerInSelf = [btn convertPoint:CGPointMake(btn.bounds.size.width / 2.0, btn.bounds.size.height / 2.0) toView:self];
    UIView *parent = self.superview;
    if (!parent) return centerInSelf;
    return [self convertPoint:centerInSelf toView:parent];
}

- (BOOL)gestureRecognizer:(UIGestureRecognizer *)gestureRecognizer shouldReceiveTouch:(UITouch *)touch {
    UIView *v = touch.view;
    while (v && v != self) {
        if ([v isKindOfClass:[UIControl class]]) return NO;
        v = v.superview;
    }
    return YES;
}

@end
