# 环形宝箱棋 · 模型 A（倍率转盘版）

32 格环形棋盘的严格最优策略和完整概率分布。起始180颗普通骰、5颗遥控骰。

新版转盘：立即前进1格、刷新宝箱、下次骰子步数×2、下次骰子步数减半（向上取整）各1/6，无效果1/3。倍率对下一次普通或遥控骰生效一次，不修改转盘即时额外前进。

- [在线首页](https://qz-i.github.io/mjgame/)
- [完整数学报告与离线精确查询器](dice_treasure_model_a/report.html)
- [计算环境与复现步骤](dice_treasure_model_a/README.txt)
- [完整项目 ZIP](dice_treasure_model_a.zip)

本地打开 index.html 即可浏览。所有概率 CSV、精确策略表及源码位于 dice_treasure_model_a/。报告使用原生 MathML 和内嵌 SVG，离线也能阅读。
