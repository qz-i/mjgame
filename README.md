# 圣星巡礼 · 一场关于运气的数学实验

雀魂 2026—2027 年末活动非官方独立数据分析。模型 A v2（倍率转盘版）。

- [在线首页、策略求解器及互动分布](https://qz-i.github.io/mjgame/)
- [完整数学报告与离线精确动作查询器](dice_treasure_model_a/report.html)
- [复现精确求解器](dice_treasure_model_a/README.txt)
- [完整网站、算法与数据 ZIP](dice_treasure_model_a.zip)

首页展示给定固定奖励110尘、独立紫礼/蓝礼各1/7及等价收益换算。推荐动作来自原有 BigInt 精确策略表；续局价值以百万分之一量化，由独立动态规划生成并与精确策略核对，使用无损预测差分编码减小首次下载。图表直接读取已审计的分布数据，不做模拟或尾部截断。

## 本地运行与验证

在仓库根目录执行：

```text
python -m http.server 8000
```

打开 http://localhost:8000/ 。浏览器从同源加载策略与数值表。无需服务器的离线版本请直接打开完整 report.html。

重新生成首页数据和价值表（需要 Node.js）：

```text
node dice_treasure_model_a/make_state_values.js
node dice_treasure_model_a/make_site_data.js
node verify_site.js
python verify_browser.py
```

Windows 无头 Edge 浏览器集成测试覆盖八节页面、常用桌面与手机宽度、倍率查询、各行动续局价值、图表单位和固定奖励、紫礼二项概率计算器。完整精确算法、历史与概率分布源码见模型目录。概率与计分假设并非官方后台数据。
