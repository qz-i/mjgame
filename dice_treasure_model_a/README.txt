模型 A（倍率转盘版）：32格宝箱棋最优策略与完整分布
打开 report.html 即可阅读数学推导、完整分布和离线精确动作查询器。
转盘：立即+1、刷新、下次×2、下次减半上取整各1/6，无效果1/3；倍率作用于下一次普通或遥控骰移动，使用后清除。
收集后按31格均匀刷新，转盘刷新30格。每箱独立5分/1分各1/7，其余5/7按0分。
普通、遥控1...6为精确平局优先顺序。
所有源代码和输出均在此目录，不依赖网络。

复现命令（PowerShell）：
node exact_policy.js
g++ -O3 -std=c++17 distribution.cpp -o distribution.exe
.\distribution.exe
node strategy_compare.js
python make_report.py
node verify_report.js

exact_original.js 为早期无倍率版本历史参考，不参与此次新版计算。
exact_policy.js 计算精确矩、策略表及动作诊断；distribution.cpp 进行完整分布传播；strategy_compare.js 比较新版固定/自适应策略。
CSV 保留19位有效数字；0 表示结构性不可达，不将非零尾部舍入为0。GCC须支持扩展 long double。
