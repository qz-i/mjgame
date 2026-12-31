// Build the compact chart data from verified model outputs, with probability strings intact.
"use strict";
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=__dirname,root=path.dirname(dir),read=n=>fs.readFileSync(path.join(dir,n),'utf8').replace(/^\ufeff/,'');
const json=n=>JSON.parse(read(n));
const exact=json('exact_moments.json'),summary=json('distribution_summary.json'),strategy=json('strategy_results.json');
assert.equal(exact.model,'A-v2');assert.equal(strategy.model,'A-v2');assert.equal(summary.audit,'PASS');
const distribution=n=>read(n).trim().split(/\r?\n/).slice(1).map(line=>{const v=line.split(',');return [Number(v[0]),v.at(-1)];});
const data={model:'A-v2',initial:{n:180,r:5},exact:exact.first,states:exact.states,summary,
 strategy:{labels:strategy.labels,onlyOrdinary:strategy.res.find(x=>x.r===0).values[0],values:strategy.res.find(x=>x.r===5).values},
 chests:distribution('chest_distribution.csv'),points:distribution('points_distribution.csv'),laps:distribution('laps_distribution.csv')};
assert(data.points.some(x=>/e-1080$/.test(x[1])));
fs.writeFileSync(path.join(root,'assets','site-data.js'),'/* Generated from verified CSV and JSON; do not edit probabilities by hand. */\nwindow.STAR_DATA='+JSON.stringify(data)+';\n');
console.log('Chart data generated:', data.chests.length,data.points.length,data.laps.length);
