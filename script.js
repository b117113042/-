const palette = ["#287d91","#76b7a8","#d3a75c","#7592aa","#9bb8c5","#b6cfc7"];
let charts = [];
function makeChart(id, config) {
  const el = document.getElementById(id);
  if (!el) return;
  const chart = new Chart(el, config);
  charts.push(chart);
}
function numberText(x) {
  if (x === null || x === undefined || Number.isNaN(Number(x))) return "—";
  return Number(x).toFixed(3).replace(/0+$/,"").replace(/\.$/,"");
}
function renderResults(data) {
  document.getElementById("sampleCount").textContent = data.sample_count ?? "—";
  document.getElementById("featureCount").textContent = data.feature_count ?? "—";
  document.getElementById("modelFeatureCount").textContent = data.model_feature_count ?? "—";
  const groups = data.group_counts || {};
  makeChart("groupChart", {type:"doughnut",data:{labels:Object.keys(groups),datasets:[{label:"樣本數",data:Object.values(groups),backgroundColor:palette,borderRadius:7}]},options:{responsive:true,plugins:{legend:{display:false}},}});
  const abundance = data.top_abundance || [];
  makeChart("abundanceChart", {type:"bar",data:{labels:abundance.map(x=>x.genus),datasets:[{label:"平均相對豐度（%）",data:abundance.map(x=>x.mean),backgroundColor:palette,borderRadius:6}]},options:{indexAxis:"y",responsive:true,plugins:{legend:{display:false}},scales:{x:{beginAtZero:true}}}});
  const alpha = data.alpha_diversity || [];
  makeChart("alphaChart", {type:"bar",data:{labels:alpha.map(x=>x.group),datasets:[{label:"平均 Shannon Index",data:alpha.map(x=>x.mean),backgroundColor:palette,borderRadius:6},{label:"標準差",data:alpha.map(x=>x.sd),backgroundColor:"#d9e5e2",borderRadius:6}]},options:{responsive:true,scales:{y:{beginAtZero:true}}}});
  const m = data.metrics || {};
  const metricBox = document.getElementById("modelMetrics");
  metricBox.innerHTML = [["Accuracy",m.accuracy],["Sensitivity",m.sensitivity],["Specificity",m.specificity],["ROC-AUC",m.auc]].map(([k,v])=>`<div><small>${k}</small><b>${v == null ? "—" : numberText(v)}</b></div>`).join("");
  document.getElementById("extraStats").textContent = `訓練集 ${data.train_count} 人；測試集 ${data.test_count} 人；五折交叉驗證準確率 ${numberText(data.cv_accuracy)}；PERMANOVA p=${numberText(data.permanova_p)}；離散度檢定 p=${numberText(data.dispersion_p)}。`;
  const table=document.createElement("table"); for(const row of [["菌屬","對照組 %","糖尿病組 %","p","BH q"],...(data.differential||[]).map(d=>[d.genus,d.control,d.t2dm,d.p,d.q])]) {const tr=table.insertRow(); row.forEach(v=>{tr.insertCell().textContent=typeof v==="number"?v.toPrecision(4):v;});} document.getElementById("diffTable").replaceChildren(table);
  const imp = data.importance || [];
  makeChart("importanceChart",{type:"bar",data:{labels:imp.map(x=>x.feature),datasets:[{label:"Mean Decrease Gini",data:imp.map(x=>x.value),backgroundColor:palette,borderRadius:5}]},options:{indexAxis:"y",responsive:true,plugins:{legend:{display:false}}}});
  document.getElementById("dataNotice").innerHTML = "<b>分析結果已載入</b><span>圖表及模型指標來自 R 分析輸出檔。</span>";
}
async function loadResults() {
  try {
    const response = await fetch("data/results.json");
    if (!response.ok) throw new Error("尚無分析輸出");
    renderResults(await response.json());
  } catch (e) {
    document.getElementById("dataNotice").innerHTML = "<b>尚未載入分析結果</b><span>請先在 RStudio 執行 R/analysis.R，並確認 docs/data/results.json 已產生。</span>";
  }
}
document.getElementById("menuToggle").addEventListener("click",()=>document.getElementById("mainNav").classList.toggle("open"));
document.querySelectorAll("#mainNav a").forEach(a=>a.addEventListener("click",()=>document.getElementById("mainNav").classList.remove("open")));
loadResults();
function forestVote(m,x){
 const votes=m.classes.map(()=>0);
 for(const t of m.trees){let n=0;while(t[n][4]!==-1){const r=t[n];n=(x[r[2]-1]<=r[3]?r[0]:r[1])-1;}votes[t[n][5]-1]++;}
 return votes.map(v=>v/m.trees.length);
}
async function loadModel(){
 const status=document.getElementById('modelStatus');
 try{
 const response=await fetch('data/model.json');if(!response.ok)throw Error('找不到模型');const m=await response.json();
 for(const c of m.checks){if(forestVote(m,c.x).some((p,i)=>Math.abs(p-c.p[i])>1e-10))throw Error('模型驗證失敗');}
 const box=document.getElementById('sliders');const inputs=[];let chart;
 function update(){const x=inputs.map(e=>Number(e.value)/100);const total=x.reduce((a,b)=>a+b,0);const out=document.getElementById('predictionText');if(total>1+1e-9){out.textContent='總豐度不可超過 100%';if(chart){chart.destroy();chart=null;}return;}const p=forestVote(m,x);out.textContent=m.classes.map((c,i)=>(c==='Control'?'非糖尿病組':'第二型糖尿病組')+' '+(p[i]*100).toFixed(1)+'%').join(' ｜ ')+'；其他菌群 '+(100*(1-total)).toFixed(2)+'%';if(chart){chart.data.datasets[0].data=p;chart.update();}else{chart=new Chart(document.getElementById('predictionChart'),{type:'doughnut',data:{labels:m.classes,datasets:[{data:p,backgroundColor:['#76b7a8','#287d91']}]}});}}
 m.features.forEach((f,i)=>{const label=document.createElement('label');const title=document.createElement('span');title.textContent=f+' ';const value=document.createElement('output');const input=document.createElement('input');input.type='range';input.min=0;input.max=Math.max(.0001,m.maxima[i]*100);input.step='any';input.style.width='100%';input.value=m.means[i]*100;const refresh=()=>{value.textContent=Number(input.value).toFixed(4)+'%';};input.addEventListener('input',()=>{refresh();update();});label.append(title,value,input);box.append(label);inputs.push(input);input.refresh=refresh;refresh();});
 function preset(x){inputs.forEach((e,i)=>{e.value=x[i]*100;e.refresh();});update();}
 document.getElementById('resetModel').onclick=()=>preset(m.means);document.getElementById('controlModel').onclick=()=>preset(m.control);document.getElementById('t2dmModel').onclick=()=>preset(m.t2dm);document.getElementById('presetButtons').hidden=false;status.textContent='真實 Random Forest 模型已載入，內建測試通過。';update();
 }catch(e){status.textContent='無法載入預測模型：'+e.message+'。請先完成 R 分析並上傳 docs/data/model.json。';}
}
loadModel();
