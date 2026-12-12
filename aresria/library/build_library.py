#!/usr/bin/env python3
"""Build the Aresria source library. Does not generate or upload the 100-person list."""
import csv
import json
from pathlib import Path

OUT = Path(__file__).resolve().parent

WEIGHTS = {
    -2: 4, -1: 12, 0: 36, 1: 18, 2: 10, 3: 6, 4: 4, 5: 3, 6: 2, 7: 2, 8: 1, 9: 1, 10: 1,
}

def item(id_, name, name_en, score, city, source, note=""):
    return {
        "id": id_,
        "name": name,
        "nameEn": name_en,
        "score": score,
        "cityResident": city,
        "source": source,
        "note": note,
    }

races = [
    # 用户文本中的种族。cityResident=true 表示适合作为中型城市常住居民被抽到。
    item("goblin", "地精", "Goblin", -2, True, "user-text"),
    item("kobold", "狗头人", "Kobold", -2, True, "user-text"),
    item("gruagach", "格鲁阿赫", "Gruagach", -2, True, "user-text", "猪首种族，城市底层"),
    item("orc", "兽人", "Orc", -1, True, "user-text"),
    item("hobgoblin", "大地精", "Hobgoblin", -1, True, "user-text"),
    item("bugbear", "熊地精", "Bugbear", -1, True, "user-text"),
    item("undead", "亡灵", "Undead", -1, False, "user-text", "不是普通市民，默认不抽入城市名单"),
    item("skeleton", "骷髅", "Skeleton", -2, False, "user-text", "不是普通市民，默认不抽入城市名单"),
    item("human", "人类", "Human", 0, True, "user-text"),
    item("dwarf", "矮人", "Dwarf", 1, True, "user-text"),
    item("gnome", "侏儒", "Gnome", 1, True, "user-text"),
    item("wood-elf", "木精灵", "Wood Elf", 2, True, "user-text"),
    item("tabaxi", "猫人", "Tabaxi", 2, True, "user-text"),
    item("centaur", "半人马", "Centaur", 2, True, "user-text"),
    item("satyr", "萨特", "Satyr", 2, True, "user-text"),
    item("moon-elf", "月精灵", "Moon Elf", 3, True, "user-text"),
    item("minotaur", "牛头人", "Minotaur", 3, True, "user-text"),
    item("tiefling", "提夫林", "Tiefling", 3, True, "user-text"),
    item("dragonborn", "龙裔", "Dragonborn", 3, True, "user-text"),
    item("sun-elf", "日精灵", "Sun Elf", 4, True, "user-text"),
    item("aquatic-elf", "水精灵", "Aquatic Elf", 4, True, "user-text"),
    item("kitsune", "狐妖", "Kitsune", 4, True, "user-text"),
    item("tengu", "天狗", "Tengu", 4, True, "user-text"),
    item("drow", "卓尔", "Drow", 5, True, "user-text"),
    item("shadar-kai", "影精灵", "Shadar-kai", 5, True, "user-text"),
    item("earth-genasi", "土元素裔", "Earth Genasi", 5, True, "user-text"),
    item("air-genasi", "风元素裔", "Air Genasi", 5, True, "user-text"),
    item("water-genasi", "水元素裔", "Water Genasi", 5, True, "user-text"),
    item("fire-genasi", "火元素裔", "Fire Genasi", 5, True, "user-text"),
    item("wood-genasi", "木元素裔", "Wood Genasi", 5, True, "user-text"),
    item("aasimar", "天界裔", "Aasimar", 6, True, "user-text"),
    item("protector-aasimar", "守护天界裔", "Protector Aasimar", 6, True, "user-text"),
    item("avariel", "翼精灵", "Avariel", 6, True, "user-text"),
    item("aarakocra", "鸟人", "Aarakocra", 7, True, "user-text"),
    item("warforged", "战俑", "Warforged", 7, True, "user-text"),
    item("scourge-aasimar", "天罚天界裔", "Scourge Aasimar", 7, True, "user-text"),
    item("vampire", "吸血鬼", "Vampire", 8, True, "user-text", "稀有，可少量住在城里"),
    item("fallen-aasimar", "堕天界裔", "Fallen Aasimar", 9, True, "user-text"),
    item("angel", "天使", "Angel", 9, True, "user-text", "稀有居民"),
    item("phoenix", "凤凰", "Phoenix", 10, True, "user-text", "最稀有居民"),
    item("dragon", "龙", "Dragon", 10, False, "user-text", "传说或强者，默认不作为普通市民抽取"),
    # 其余文本种族：保留在库里，默认不进入城市常住抽取
    item("lamia", "拉米亚", "Lamia", 2, False, "user-text", "默认不抽入城市名单"),
    item("naga", "娜迦", "Naga", 3, False, "user-text", "默认不抽入城市名单"),
    item("harpy", "鹰身女妖", "Harpie", -1, False, "user-text", "默认不抽入城市名单"),
    item("dullahan", "无头骑士", "Dullahan", 4, False, "user-text", "默认不抽入城市名单"),
    item("siren", "海妖", "Siren", 3, False, "user-text", "默认不抽入城市名单"),
    item("fae", "妖精", "Fae", 4, False, "user-text", "默认不抽入城市名单"),
    item("selkie", "海豹人", "Selkie", 2, False, "user-text", "默认不抽入城市名单"),
    item("spriggan", "树人", "Spriggan", 2, False, "user-text", "默认不抽入城市名单"),
    item("mermaid", "人鱼", "Mermaid", 3, False, "user-text", "默认不抽入城市名单"),
    item("undine", "温蒂妮", "Undine", 4, False, "user-text", "默认不抽入城市名单"),
    item("troll", "巨魔", "Troll", -1, False, "user-text", "默认不抽入城市名单"),
    item("nixie", "妮克丝", "Nixie", 2, False, "user-text", "默认不抽入城市名单"),
    item("dryad", "树精", "Dryad", 3, False, "user-text", "默认不抽入城市名单"),
    item("demon", "恶魔", "Demon", 5, False, "user-text", "默认不抽入城市名单"),
    item("banshee", "报丧女妖", "Banshee", 3, False, "user-text", "默认不抽入城市名单"),
    item("shapeshifter", "变形者", "Shape-shifter", 3, False, "user-text", "默认不抽入城市名单"),
    item("imp", "小恶魔", "Imp", -1, False, "user-text", "默认不抽入城市名单"),
    item("werewolf", "狼人", "Werewolf", 1, False, "user-text", "默认不抽入城市名单"),
    item("succubus", "魅魔", "Succubus", 4, False, "user-text", "默认不抽入城市名单"),
    item("triton", "特里同", "Triton", 3, False, "user-text", "默认不抽入城市名单"),
    item("yuan-ti", "蛇人", "Yuan-ti", 3, False, "user-text", "默认不抽入城市名单"),
    item("slime-girl", "史莱姆娘", "slime_girl", 1, False, "user-text", "默认不抽入城市名单"),
    item("wendigo", "温迪戈", "Wendigo", -2, False, "user-text", "默认不抽入城市名单"),
    item("jinn", "神怪", "Jinn", 6, False, "user-text", "默认不抽入城市名单"),
    item("djinn", "灯神", "Djinn", 6, False, "user-text", "默认不抽入城市名单"),
    item("grotesque", "石像鬼", "Grotesque", 2, False, "user-text", "默认不抽入城市名单"),
    item("giant", "巨人", "Giant", 5, False, "user-text", "默认不抽入城市名单"),
    item("golem", "魔像", "Golem", 3, False, "user-text", "默认不抽入城市名单"),
    item("basilisk", "蛇怪", "Basilisk", 2, False, "user-text", "怪物，默认不抽入城市名单"),
    item("hag", "巫婆", "hag", -1, False, "user-text", "默认不抽入城市名单"),
    item("gorgon", "蛇发女妖", "Gorgon", 4, False, "user-text", "默认不抽入城市名单"),
    item("oni", "鬼族", "Oni", 2, False, "user-text", "默认不抽入城市名单"),
    item("kelpie", "凯尔派", "Kelpie", 2, False, "user-text", "默认不抽入城市名单"),
    item("chimera", "喀迈拉", "Chimera", 3, False, "user-text", "怪物，默认不抽入城市名单"),
    item("cyclops", "独眼巨人", "Cyclops", 2, False, "user-text", "默认不抽入城市名单"),
    item("krampus", "坎卜斯", "Krampus", -1, False, "user-text", "默认不抽入城市名单"),
    item("kraken", "克拉肯", "Kraken", 8, False, "user-text", "怪物，默认不抽入城市名单"),
]

occupations = [
    item("beggar", "乞丐", "Beggar", -2, True, "draft"),
    item("scavenger", "拾荒人", "Scavenger", -2, True, "draft"),
    item("sewer-cleaner", "阴沟清理工", "Sewer cleaner", -2, True, "draft"),
    item("ratcatcher", "捕鼠人", "Ratcatcher", -2, True, "draft"),
    item("laborer", "苦力", "Laborer", -1, True, "draft"),
    item("dock-porter", "码头搬运工", "Dock porter", -1, True, "draft"),
    item("washer", "洗衣妇", "Washer", -1, True, "draft"),
    item("street-sweeper", "清道夫", "Street sweeper", -1, True, "draft"),
    item("night-soil", "掏粪工", "Night-soil collector", -1, True, "draft"),
    item("shop-clerk", "店员", "Shop clerk", 0, True, "draft"),
    item("carter", "车夫", "Carter", 0, True, "draft"),
    item("farmer", "农夫", "Farmer", 0, True, "draft"),
    item("fisher", "渔夫", "Fisher", 0, True, "draft"),
    item("kitchen-hand", "帮厨", "Kitchen hand", 0, True, "draft"),
    item("servant", "杂役", "Servant", 0, True, "draft"),
    item("stablehand", "马夫", "Stablehand", 0, True, "draft"),
    item("messenger", "信使", "Messenger", 0, True, "draft"),
    item("gardener", "园丁", "Gardener", 0, True, "draft"),
    item("maid", "女佣", "Maid", 0, True, "draft"),
    item("baker", "面包师", "Baker", 1, True, "draft"),
    item("carpenter", "木匠", "Carpenter", 1, True, "draft"),
    item("tailor", "裁缝", "Tailor", 1, True, "draft"),
    item("cobbler", "鞋匠", "Cobbler", 1, True, "draft"),
    item("tavern-server", "酒馆侍者", "Tavern server", 1, True, "draft"),
    item("butcher", "屠夫", "Butcher", 1, True, "draft"),
    item("potter", "陶匠", "Potter", 1, True, "draft"),
    item("tanner", "皮匠", "Tanner", 1, True, "draft"),
    item("blacksmith", "铁匠", "Blacksmith", 2, True, "draft"),
    item("cook", "厨师", "Cook", 2, True, "draft"),
    item("hunter", "猎人", "Hunter", 2, True, "draft"),
    item("guard", "卫兵", "Guard", 2, True, "draft"),
    item("innkeeper", "旅店老板", "Innkeeper", 2, True, "draft"),
    item("brewer", "酿酒师", "Brewer", 2, True, "draft"),
    item("stonemason", "石匠", "Stonemason", 2, True, "draft"),
    item("boatman", "船夫", "Boatman", 2, True, "draft"),
    item("merchant", "商人", "Merchant", 3, True, "draft"),
    item("physician", "医师", "Physician", 3, True, "draft"),
    item("ship-owner", "船主", "Ship owner", 3, True, "draft"),
    item("scribe", "抄写员", "Scribe", 3, True, "draft"),
    item("jeweler", "珠宝匠", "Jeweler", 3, True, "draft"),
    item("weaponsmith", "武器匠", "Weaponsmith", 3, True, "draft"),
    item("guild-master-craft", "行会师傅", "Guild master craftsman", 4, True, "draft"),
    item("priest", "祭司", "Priest", 4, True, "draft"),
    item("apothecary", "药剂师", "Apothecary", 4, True, "draft"),
    item("accountant", "账房", "Accountant", 4, True, "draft"),
    item("librarian", "图书管理员", "Librarian", 4, True, "draft"),
    item("enchanter-apprentice", "附魔师", "Enchanter", 4, True, "draft"),
    item("wealthy-merchant", "富商", "Wealthy merchant", 5, True, "draft"),
    item("judge", "法官", "Judge", 5, True, "draft"),
    item("knight", "骑士", "Knight", 5, True, "draft"),
    item("mage", "法师", "Mage", 5, True, "draft"),
    item("banker", "钱庄掌柜", "Banker", 5, True, "draft"),
    item("guild-head", "行会会长", "Guild head", 6, True, "draft"),
    item("high-priest", "高阶祭司", "High priest", 6, True, "draft"),
    item("city-guard-captain", "城防官", "City guard captain", 6, True, "draft"),
    item("alchemist", "炼金术士", "Alchemist", 6, True, "draft"),
    item("great-merchant", "大商人", "Great merchant", 7, True, "draft"),
    item("court-physician", "宫廷医师", "Court physician", 7, True, "draft"),
    item("archmage", "大法师", "Archmage", 7, True, "draft"),
    item("noble", "贵族", "Noble", 8, True, "draft"),
    item("magistrate", "市政官", "Magistrate", 8, True, "draft"),
    item("high-noble", "大贵族", "High noble", 9, True, "draft"),
    item("city-lord", "城主", "City lord", 9, True, "draft"),
    item("royalty", "王室成员", "Royalty", 10, True, "draft"),
]

surnames = [
    item("no-surname", "无姓", "No surname", -2, True, "draft", "没有家族姓"),
    item("ashpit", "灰坑", "Ashpit", -2, True, "draft", "占位卑姓"),
    item("mudlane", "泥巷", "Mudlane", -2, True, "draft", "占位卑姓"),
    item("nameless", "弃名", "Nameless", -2, True, "draft", "占位卑姓"),
    item("ditch", "沟渠", "Ditch", -1, True, "draft", "占位卑姓"),
    item("brokenboot", "破靴", "Brokenboot", -1, True, "draft", "占位卑姓"),
    item("coaldust", "煤灰", "Coaldust", -1, True, "draft", "占位卑姓"),
    item("wetgrass", "湿草", "Wetgrass", -1, True, "draft", "占位卑姓"),
    item("smith", "史密斯", "Smith", 0, True, "draft", "职业姓"),
    item("miller", "米勒", "Miller", 0, True, "draft", "职业姓"),
    item("baker", "贝克", "Baker", 0, True, "draft", "职业姓"),
    item("cooper", "库珀", "Cooper", 0, True, "draft", "职业姓"),
    item("tanner", "坦纳", "Tanner", 0, True, "draft", "职业姓"),
    item("carter", "卡特", "Carter", 0, True, "draft", "职业姓"),
    item("wright", "莱特", "Wright", 1, True, "draft", "职业姓"),
    item("fletcher", "弗莱彻", "Fletcher", 1, True, "draft", "职业姓"),
    item("fisher", "费舍尔", "Fisher", 1, True, "draft", "职业姓"),
    item("mason", "梅森", "Mason", 1, True, "draft", "职业姓"),
    item("brook", "布鲁克", "Brook", 2, True, "draft", "地名姓"),
    item("hill", "希尔", "Hill", 2, True, "draft", "地名姓"),
    item("wood", "伍德", "Wood", 2, True, "draft", "地名姓"),
    item("ford", "福特", "Ford", 2, True, "draft", "地名姓"),
    item("reed", "里德", "Reed", 2, True, "draft", "地名姓"),
    item("stone", "斯通", "Stone", 3, True, "draft", "地名姓"),
    item("marsh", "马什", "Marsh", 3, True, "draft", "地名姓"),
    item("goldscale", "金秤", "Goldscale", 3, True, "draft", "商号占位"),
    item("silversail", "银帆", "Silversail", 4, True, "draft", "商号占位"),
    item("redforge", "赤炉", "Redforge", 4, True, "draft", "商号占位"),
    item("whitesail", "白帆", "Whitesail", 4, True, "draft", "商号占位"),
    item("whitetower", "白塔", "Whitetower", 5, True, "draft", "名门占位"),
    item("greenbranch", "青枝", "Greenbranch", 5, True, "draft", "名门占位"),
    item("northgate", "北门", "Northgate", 5, True, "draft", "名门占位"),
    item("longbridge", "长桥", "Longbridge", 6, True, "draft", "名门占位"),
    item("highwall", "高墙", "Highwall", 6, True, "draft", "名门占位"),
    item("duskbell", "暮钟", "Duskbell", 7, True, "draft", "勋爵占位"),
    item("ironcrown", "铁冠", "Ironcrown", 7, True, "draft", "勋爵占位"),
    item("silvermoon", "银月", "Silvermoon", 8, True, "draft", "贵族占位"),
    item("goldencrown", "金冠", "Goldencrown", 9, True, "draft", "贵族占位"),
    item("royal-aresria", "王室", "Royal", 10, True, "draft", "王室占位，待换成 Aresria 王室名"),
]

def check(rows, label, require_city_buckets):
    ids = [r["id"] for r in rows]
    if len(ids) != len(set(ids)):
        raise SystemExit(f"duplicate id in {label}")
    for r in rows:
        if r["score"] < -2 or r["score"] > 10:
            raise SystemExit(f"score out of range: {label} {r['id']}")
    if require_city_buckets:
        for score in range(-2, 11):
            n = sum(1 for r in rows if r["cityResident"] and r["score"] == score)
            if n == 0:
                raise SystemExit(f"{label} missing city entries for score {score}")

check(races, "races", True)
check(occupations, "occupations", True)
check(surnames, "surnames", True)

library = {
    "world": "Aresria",
    "purpose": "网页名单和 Discord 随机职业、姓氏、种族共用的资料库。不含已经生成的 100 人名单。",
    "scoreMin": -2,
    "scoreMax": 10,
    "scoreNote": "范围按 -2 到 10。原文也写过「-3 和 3 一样少见」，若下限是 -3，再补 -3 这一档。",
    "scoreWeights": {str(k): v for k, v in WEIGHTS.items()},
    "weightNote": "权重属于分数，不属于单条资料。起草比例，0 最高，离 0 越远越低，10 最低。",
    "drawRule": [
        "只从 cityResident 为 true 的条目里抽。",
        "先按 scoreWeights 抽出一个分数。",
        "再从该分数的条目里均匀抽出一条。",
        "种族、职业、姓氏分开抽，互不影响。",
        "同一条资料可以在 100 人名单里重复出现。",
        "出身总分 = 种族分 + 职业分 + 姓氏分。",
    ],
    "listSize": 100,
    "upload": False,
    "races": races,
    "occupations": occupations,
    "surnames": surnames,
}

(OUT / "aresria-library.json").write_text(
    json.dumps(library, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
)

def write_csv(name, rows):
    path = OUT / name
    with path.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=["id", "name", "nameEn", "score", "cityResident", "source", "note"])
        w.writeheader()
        for r in sorted(rows, key=lambda x: (x["score"], x["name"])):
            w.writerow(r)

write_csv("races.csv", races)
write_csv("occupations.csv", occupations)
write_csv("surnames.csv", surnames)

def summary(rows):
    lines = []
    for score in range(-2, 11):
        city = [r["name"] for r in rows if r["score"] == score and r["cityResident"]]
        other = [r["name"] for r in rows if r["score"] == score and not r["cityResident"]]
        bit = f"{score}: " + ("、".join(city) if city else "（无常住）")
        if other:
            bit += "；不默认抽取：" + "、".join(other)
        lines.append(bit)
    return "\n".join(lines)

readme = f"""# Aresria 资料库

这是给程序读取的资料库，不是已经生成的 100 人名单。网页上的名单由程序按这里的规则跑出来，这份资料没有上传到网站。

世界：Aresria

## 文件

- `aresria-library.json`：程序主文件，含种族、职业、姓氏、分数和权重。
- `races.csv`、`occupations.csv`、`surnames.csv`：方便查看和修改的表格。
- `score-weights.csv`：各分数的抽取权重。

## 抽取规则

1. 只从 `cityResident` 为 true 的条目里抽。
2. 先按分数权重抽出一个分数。
3. 再从该分数的条目里均匀抽出一条。
4. 种族、职业、姓氏分开抽。
5. 同一条资料可以重复出现。
6. 出身总分 = 种族分 + 职业分 + 姓氏分。

分数范围先按 -2 到 10。若下限其实是 -3，再补 -3。

权重是起草比例：

| 分数 | -2 | -1 | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 权重 | 4 | 12 | 36 | 18 | 10 | 6 | 4 | 3 | 2 | 2 | 1 | 1 | 1 |

## 种族

来自你之前附的四份种族文本。适合住在中型城市的标为常住。亡灵、怪物和传说种族留在库里，默认不抽。

{summary(races)}

## 职业

{summary(occupations)}

## 姓氏

高分姓氏仍是占位名，之后可以换成 Aresria 自己的家族名。

{summary(surnames)}
"""
(OUT / "资料库说明.md").write_text(readme, encoding="utf-8")

with (OUT / "score-weights.csv").open("w", newline="", encoding="utf-8-sig") as f:
    w = csv.writer(f)
    w.writerow(["score", "weight"])
    for k, v in WEIGHTS.items():
        w.writerow([k, v])

print("races", len(races), "city", sum(r["cityResident"] for r in races))
print("occupations", len(occupations))
print("surnames", len(surnames))
