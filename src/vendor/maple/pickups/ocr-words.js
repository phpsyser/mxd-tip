// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
const end = /^$/u;
const houndEnd = /^(?:的|卡片|$)/u;
const mineralEnd = /^(?:碎片|$)/u;
const scrollEnd = /^(?:\s*\d{1,3}%)?$/u;
export const automaticPickupWords = [
    ['水晶', '水品'], ['蘑菇', '磨菇'], ['白雪', '自雪'],
    ['猎犬', '猎大 借犬', houndEnd], ['獵犬', '獵大', houndEnd],
    ['羽毛', '羽目 羽自 羽光 羽手', end],
    ['母矿', '毋矿 毌矿 母旷', mineralEnd], ['母礦', '毋礦', mineralEnd],
    ['药水', '药氷 药永', end], ['藥水', '藥氷 藥永', end],
    ['蜗牛壳', '蜗午壳 蜗牛売', end], ['蜗牛', '蜗午'], ['卷轴', '卷铀 卷抽', scrollEnd, 'simplified'], ['卷軸', '卷抽', scrollEnd, 'traditional'],
    ['卡片', '卞片 卡爿', end],
    ['黄晶', '黄品'], ['朱矿', '朱旷'], ['紫矿', '紫旷'], ['锂矿', '锂旷 里矿'], ['铜矿', '同矿'], ['银矿', '艮矿'], ['金矿', '全矿'],
    ['金刚石', '金冈石'], ['猫眼石', '猫眼右'], ['月光石', '月光右'], ['星石', '星右'], ['魔法石', '魔法右'],
    ['智慧', '知慧'], ['幸运', '辛运'],
    ['芽孢', '牙孢'], ['嫩芽', '嫩牙'], ['金牙', '金芽'], ['木妖', '木夭'], ['树液', '树夜'], ['漂漂猪', '票票猪'],
    ['僵尸', '僵户'], ['独眼', '独目'], ['石球', '石求'], ['独角狮', '独角师'], ['白狼', '自狼'], ['蝴蝶', '胡蝶'],
    ['汁液', '计液'], ['墨汁', '墨计'], ['姜汁', '姜计'], ['火药', '火约'], ['螺丝钉', '螺丝丁'], ['钢板', '钢扳'],
    ['白色', '自色'], ['白衣', '自衣'], ['蓝色', '篮色'], ['万能', '方能'],
    ['啤酒', '啤洒'], ['红酒', '红洒'], ['米酒', '米洒'], ['牛奶', '牛乃'], ['黄油', '黄由'], ['奶酪', '奶酷'],
    ['猪肉', '猪内'], ['鸡肉', '鸡内'], ['草莓', '草每'], ['菠萝', '波萝'], ['糖葫芦', '糖胡芦'], ['樱桃', '樱挑'],
    ['西瓜', '西爪'], ['饼干', '饼千'], ['汉堡', '汉保'], ['三明治', '三明冶'], ['咖啡', '咖非'],
    ['鳗鱼', '曼鱼'], ['鱿鱼', '尤鱼'], ['旗鱼', '其鱼'], ['鲑鱼', '圭鱼'],
    ['弓矢', '弓失 弓天'], ['弩矢', '弩失'], ['回城', '回成'], ['召回石', '召回司'], ['祝福', '视福'], ['命中', '命申'], ['回避', '回辟'], ['跳跃', '跳趺'],
    ['长枪', '长抢'], ['手杖', '手仗'], ['皮帽', '皮冒'], ['上衣', '上依'], ['眼饰', '眼饬'], ['脸饰', '脸饬'],
];
export const reviewPickupWords = [
    ['矿石', '旷石 矿右'], ['原石', '原右'], ['宝石', '宝右'],
    ['钻石', '钻右'], ['石榴石', '石溜石'], ['蛋白石', '蛋自石'], ['海蓝石', '海篮石'], ['蓝宝石', '篮宝石'],
    ['碎片', '碎爿 碎斤'], ['结晶', '结品'], ['结晶体', '结晶休'], ['粉末', '粉未'], ['齿轮', '齿纶'],
    ['螺丝', '螺纟'], ['钢铁', '钢失'], ['木材', '木村'], ['木板', '木扳'], ['皮革', '皮苹'], ['布料', '布科'],
    ['尖牙', '尖芽'], ['獠牙', '燎牙'], ['利爪', '利瓜'], ['尖爪', '尖瓜'], ['鳞片', '鳞爿'],
    ['甲壳', '甲売'], ['硬壳', '硬売'], ['翅膀', '翅傍'],
    ['触角', '触用'], ['尾巴', '尾巳'], ['犄角', '畸角'], ['羽翼', '羽冀'],
    ['羽毛', '朋毛 刀毛', end],
    ['日块', '日期', end], ['精灵的', '精灵时'], ['日光', '日究', /精灵/u],
    ['药丸', '药九'], ['药剂', '药济'], ['药草', '药早'], ['蜂蜜', '蜂密'],
    ['蘑菇汤', '蘑菇场'], ['果汁', '果什'], ['饭团', '饭困'], ['配方', '配万'], ['秘方', '秘万'],
    ['项链', '项琏', end], ['戒指', '戎指'], ['耳环', '耳坏'], ['耳饰', '耳饬'], ['吊坠', '吊堕'],
    ['勋章', '勋童'], ['徽章', '徽童'], ['头盔', '头盆'], ['头巾', '头中'], ['披风', '披凤'],
    ['斗篷', '斗蓬'], ['手套', '手夽'], ['护腕', '护碗'], ['盾牌', '盾脾'], ['铠甲', '铠田'], ['腰带', '腰帯'],
    ['长剑', '长剣'], ['短剑', '短剣'], ['双手剑', '双手剣'], ['法杖', '法仗'], ['短杖', '短仗'],
    ['长杖', '长仗'], ['弩弓', '弩引'], ['飞镖', '飞漂'], ['箭矢', '箭失'], ['子弹', '子惮'], ['火枪', '火抢'],
    ['魔力', '魔カ 质力 質力'], ['图纸', '图低'], ['图鉴', '图签'], ['手册', '手删'], ['书页', '书顶'],
    ['信封', '信対'], ['钥匙', '钥匙匕'], ['通行证', '通行征'], ['入场券', '入场劵'], ['兑换券', '兑换劵'],
    ['纪念币', '纪念巾'], ['藥水', '藥氷 藥永', end], ['礦石', '礦右'],
    ['寶石', '寶右'], ['護腕', '護碗'], ['披風', '披鳳'], ['入場券', '入場劵'],
];
export const equipmentPickupWords = [
    ['攻击', '攻去'], ['防御', '防卸'], ['智力', '智カ'], ['力量', '力最'], ['敏捷', '敏婕'],
    ['运气', '运汽'], ['命中率', '命申率'], ['回避率', '回辟率'], ['移动速度', '移功速度'], ['跳跃力', '跳趺力'],
];
function compile(words) {
    const byMisread = new Map();
    for (const [standard, misreads, right, script] of words)
        for (const misread of misreads.split(' ')) {
            const entries = byMisread.get(misread) ?? [];
            entries.push({ standard, right, script });
            byMisread.set(misread, entries);
        }
    const pattern = new RegExp([...byMisread.keys()].sort((a, b) => b.length - a.length).join('|'), 'gu');
    return { byMisread, pattern };
}
const automatic = compile(automaticPickupWords);
const review = compile([...automaticPickupWords, ...reviewPickupWords]);
const equipmentReview = compile([...automaticPickupWords, ...reviewPickupWords, ...equipmentPickupWords]);
const truncatedEnd = /(?:\.{2,}|…+)$/u;
const traditionalText = /[獲獵藥礦寶護風軸]/u;
const wordMatchesScript = (name, word) => !word.script || word.script === (traditionalText.test(name) ? 'traditional' : 'simplified');
export function correctPickupSpelling(name) {
    return name.replace(automatic.pattern, (misread, start) => {
        const right = name.slice(start + misread.length);
        return automatic.byMisread.get(misread).find(word => wordMatchesScript(name, word)
            && (!word.right || word.right.test(right)))?.standard ?? misread;
    });
}
export function pickupSpellingCandidates(name) {
    if (truncatedEnd.test(name))
        return [];
    const dictionary = /卷[轴軸铀抽]|帽|盔|披[风風凤鳳]|[套靴鞋杖弓剑劍]|铠甲|盾牌|耳[环環饰飾]|[项項][链鏈鍊琏]|戒指/u.test(name)
        ? equipmentReview : review;
    let candidates = [''], end = 0;
    for (const match of name.matchAll(dictionary.pattern)) {
        const start = match.index, misread = match[0], through = start + misread.length;
        const words = dictionary.byMisread.get(misread).filter(word => wordMatchesScript(name, word)
            && (!word.right || word.right.test(name.slice(through))));
        if (!words.length)
            continue;
        candidates = candidates.flatMap(prefix => words.map(word => prefix + name.slice(end, start) + word.standard));
        if (candidates.length > 4)
            return [];
        end = through;
    }
    const automaticName = correctPickupSpelling(name);
    return [...new Set(candidates.map(prefix => prefix + name.slice(end)))].filter(candidate => candidate !== automaticName);
}
