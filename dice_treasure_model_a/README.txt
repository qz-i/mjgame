
模型 A：32格宝箱棋最优策略与完整分布
打开 report.html 即可阅读数学推导、完整分布和离线精确动作查询器。
收集后按31格均匀刷新，转盘刷新30格。每箱独立5分/1分各1/7，其余5/7按0分。
普通、遥控1...6 为精确平局优先顺序。
所有源代码和输出均在此目录，不依赖网络。

复现命令（PowerShell）：
node exact_policy.js
g++ -O3 -std=c++17 distribution.cpp -o distribution.exe
.\distribution.exe
node strategy_diagnostics.js
node threshold_compare.js
node adaptive_compare.js
node human_strategy.js
python make_report.py
node verify_report.js

exact_original.js 是最初实算的源码（两个解释），不必为模型 A 重跑。
exact_policy.js 精确解并保存 policy.bin；distribution.cpp 在该查表策略下运算。
前向全分布和生成器有归一化/矩/尾部/策略有效性审计。
三份 CSV 保留19位有效数字；0 表示结构性不可达，不会把正概率尾部置零。
GCC须支持扩展 long double；本机 D:\bin\g++.exe 编译执行通过。

