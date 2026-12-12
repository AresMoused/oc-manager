# Aresria 居民认领名单

公共名单，绑定世界名 `Aresria`。不写进某个 Discord 账号的私人世界副本。

## 生成 100 人名单

```bash
python3 aresria/generate_roster.py
```

- 种子：`20261213`
- 输入：`aresria/library/aresria-library.json`
- 输出：`aresria/seed/roster.json`（提交进仓库的初始数据）

运行时公共数据存于 R2 键 `aresria/roster.json`；未配置 R2 时用 `data/aresria/roster.json`，首次从 seed 复制。

## 页面

- `/aresria` — 名单与认领
- `/aresria/admin` — 管理员按条编辑（`ADMIN_USER_IDS` / `ADMIN_ROLE_IDS`）
