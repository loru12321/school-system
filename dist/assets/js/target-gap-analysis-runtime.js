(function(e){if(!e)return;function J(){return typeof e.ensureLazySectionLoaded=="function"&&e.ensureLazySectionLoaded("drill-modal"),e.document.getElementById("drill-modal")}function z(y,C,B){const $=Array.isArray(e.RAW_DATA)?e.RAW_DATA:[],M=Array.isArray(e.SUBJECTS)?e.SUBJECTS:[],E=e.CONFIG||{},O=e.TEACHER_MAP&&typeof e.TEACHER_MAP=="object"?e.TEACHER_MAP:{},D=e.getEquivalentSchoolStudents(y);if(!D.length)return;const F=e.getTargetConfigBySchool(y).value||{t1:0,t2:0},g=parseInt(C==="ind1"?F.t1:F.t2);if(!g)return e.alert(`未找到 ${y} 的目标设定，请先导入目标人数Excel。`);const p=t=>String(t!=null?t:"").replace(/[&<>"']/g,a=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[a]),o=Number(B);if(!Number.isFinite(o)||o<=0)return e.alert("划线分数无效，无法生成指标冲刺名单。");const I=[...D].filter(t=>typeof(t==null?void 0:t.total)=="number"&&Number.isFinite(t.total)).sort((t,a)=>a.total-t.total),U=I.filter(t=>t.total>=o),K=I.filter(t=>t.total<o),R=U.length,b=g-R,w=Math.max(5,Math.ceil(g*.1));let u=0,A="";b>0?(u=b+w,A=`当前差 <strong style="color:red">${b}</strong> 人达标。已为您筛选最接近目标的 <strong>${u}</strong> 名潜力生（含 ${w} 名保险备份）。`):(u=w,A=`当前已达标 (超 ${Math.abs(b)} 人)。建议继续关注线下前 <strong>${u}</strong> 名学生，防止上线生波动下滑。`);let c=K.slice(0,u);if(c.length===0)return e.alert("线下没有更多学生可供挖掘了。");const Q=typeof e.filterRowsToTownshipSchools=="function"?e.filterRowsToTownshipSchools($||[]):Array.isArray($)?$:[],j={};M.forEach(t=>{const a=Q.map(i=>{var s;return(s=i==null?void 0:i.scores)==null?void 0:s[t]}).filter(i=>typeof i=="number"&&Number.isFinite(i)),r=a.length?a.reduce((i,s)=>i+s,0)/a.length:0,f=a.length>1?a.reduce((i,s)=>i+Math.pow(s-r,2),0)/a.length:0;j[t]={mean:r,sd:Math.sqrt(f)}}),c=c.map(t=>{const a=o-t.total;let r=M;E&&Array.isArray(E.totalSubs)&&(r=E.totalSubs);const f=n=>{const l=`${t.class}_${n}`;let h=O[l];if(h){const d=p(String(h).charAt(0));return`${p(n)}<small style="color:#666; font-size:0.9em;">(${d}师)</small>`}return p(n)};let i=[],s=[];r.forEach(n=>{var h;const l=(h=t==null?void 0:t.scores)==null?void 0:h[n];if(typeof l=="number"&&Number.isFinite(l)){const d=j[n]||{mean:0,sd:0},x=l-d.mean,P=d.sd>1e-4?x/d.sd:x/10,q={name:n,diff:x,zScore:P};i.push(q),(d.sd>1e-4&&P<=-.5||d.sd<=1e-4&&x<-5)&&s.push(q)}}),i.sort((n,l)=>n.zScore-l.zScore),s.sort((n,l)=>n.zScore-l.zScore);let m="",S="";if(s.length>0){const n=s.slice(0,2);m=n.map(l=>f(l.name)).join("、"),S=n.map(l=>l.diff.toFixed(1)).join(" / ")}else{const n=i.slice(0,2);n.length>0?(m="<span style='font-size:10px; color:#666; border:1px solid #ccc; padding:0 2px; border-radius:2px; margin-right:2px;'>潜力</span>"+n.map(l=>f(l.name)).join("、"),S=n.map(l=>(l.diff>0?"+":"")+l.diff.toFixed(1)).join(" / ")):(m="数据不足",S="-")}return{name:t.name,class:t.class,total:t.total,scoreGap:a,worstSub:m,worstDiff:S}});const N=`${y} - ${C==="ind1"?"指标一":"指标二"} 冲刺名单 (目标:${g}人)`;let v=`
            <div class="info-bar">
                <div>🎯 <strong>划线分数：${B} 分</strong></div>
                <div style="margin-top:4px;">📊 现状：已达标 ${R} 人 / 目标 ${g} 人。</div>
                <div style="margin-top:4px; color:#0369a1;">💡 策略：${A}</div>
            </div>
            <div class="table-wrap">
                <table class="comparison-table">
                    <thead>
                        <tr>
                            <th>班级</th>
                            <th>姓名</th>
                            <th>当前总分</th>
                            <th>距划线差</th>
                            <th style="background:#fee2e2; color:#b91c1c;">🆘 建议补救学科</th>
                            <th>与年级均分差</th>
                        </tr>
                    </thead>
                    <tbody>
        `;c.forEach(t=>{const a=t.worstSub.includes("潜力"),r=a?"color:#64748b; font-size:12px;":"color:#b91c1c; font-weight:bold;",f=a?"color:#64748b;":"color:#b91c1c; font-weight:bold;",i=Math.max(0,Math.min(100,t.total/o*100)),s=i.toFixed(1),m=i>=98?"#d97706":"#0f766e";v+=`
                <tr>
                    <td style="vertical-align:middle;">${p(t.class)}</td>
                    <td style="vertical-align:middle;">
                        <div style="font-weight:bold; font-size:14px;">${p(t.name)}</div>
                    </td>

                    <!-- 🟢 改造：当前总分 + 可视化进度条 -->
                    <td style="vertical-align:middle;">
                        <div style="display:flex; justify-content:space-between; align-items:flex-end; font-size:12px; margin-bottom:2px;">
                            <span style="font-weight:800; font-size:15px; color:#333;">${t.total}</span>
                            <span style="color:#94a3b8; transform:scale(0.9);">目标:${o}</span>
                        </div>
                        <div style="width:100%; height:6px; background:#e2e8f0; border-radius:3px; overflow:hidden;" title="达成率: ${s}%">
                            <div style="width:${s}%; height:100%; background:${m}; border-radius:3px;"></div>
                        </div>
                    </td>

                    <td style="vertical-align:middle;">
                        <span class="badge" style="background:#eff6ff; color:#1d4ed8; border:1px solid #dbeafe; font-size:12px;">
                            -${t.scoreGap.toFixed(1)}
                        </span>
                    </td>

                    <td style="vertical-align:middle; ${r}">
                        ${t.worstSub}
                    </td>

                    <td style="vertical-align:middle; ${f}">
                        ${t.worstDiff}
                    </td>
                </tr>
            `}),v+="</tbody></table></div>",J();const G=e.document.getElementById("drill-title"),L=e.document.getElementById("drill-back-btn"),_=e.document.getElementById("drill-content"),k=e.document.getElementById("drill-footer"),W=e.document.getElementById("drill-modal");G&&(G.innerText=N),L&&L.classList.add("hidden"),_&&(_.innerHTML=v);const T={};c.forEach(t=>{T[t.class]=(T[t.class]||0)+1});const V=Object.entries(T).map(([t,a])=>`${String(t).endsWith("班")?t:`${t}班`}:${a}人`).join("， ");k&&(k.innerText=`各班潜力生分布：${V} (请平衡各班指标压力)`),e.DrillSystem&&(e.DrillSystem.exportData={type:"gap",fileName:N,data:c});const H=e.document.getElementById("drill-export-btn");H&&H.classList.remove("hidden"),W&&(W.style.display="flex")}e.analyzeTargetGap=z,e.TargetGapAnalysisRuntime={analyzeTargetGap:z}})(typeof window!="undefined"?window:globalThis);
