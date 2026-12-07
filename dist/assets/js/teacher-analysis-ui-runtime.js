var uiDeclaredAttrs=globalThis.uiDeclaredAttrs||(globalThis.uiDeclaredAttrs=function(x,k,...H){const A=x==="change"?"data-ui-change":x==="input"?"data-ui-input":"data-ui-action",t=L=>String(L).replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/'/g,"&#39;").replace(/</g,"&lt;").replace(/>/g,"&gt;"),O=H.length?` data-ui-args="${t(JSON.stringify(H))}"`:"";return`${A}="call" data-ui-call="${t(k)}"${O}`});(()=>{if(typeof window=="undefined"||window.__TEACHER_ANALYSIS_UI_RUNTIME_PATCHED__)return;const i=typeof window.teacherToNumber=="function"?window.teacherToNumber:((e,s=0)=>{const a=Number(e);return Number.isFinite(a)?a:s}),x=typeof window.teacherFormatPercent=="function"?window.teacherFormatPercent:((e,s=1)=>`${(i(e,0)*100).toFixed(s)}%`),k=typeof window.teacherFormatSigned=="function"?window.teacherFormatSigned:((e,s=1)=>{const a=i(e,0);return`${a>=0?"+":""}${a.toFixed(s)}`});function H(e){const s=i(e,NaN);return Number.isFinite(s)?Number.isInteger(s)?String(s):s.toFixed(1).replace(/\.0$/,""):"-"}function A(e,s){var d,g;let a=(s==null?void 0:s.thresholds)||((d=window.THRESHOLDS)==null?void 0:d[e])||null;(!a||!Number.isFinite(i(a.exc,NaN))&&!Number.isFinite(i(a.pass,NaN)))&&typeof((g=window.ThresholdRuntime)==null?void 0:g.resolvePair)=="function"&&(a=window.ThresholdRuntime.resolvePair(e,[])),a=a||{};const n=i(a.exc,NaN),l=i(a.pass,NaN),c=i(a.low,NaN),u=Number.isFinite(c)?c:Number.isFinite(l)?l*.6:NaN;return{exc:n,pass:l,low:u,excText:H(n),passText:H(l),lowText:H(u)}}const t=typeof window.teacherEscapeHtml=="function"?window.teacherEscapeHtml:(e=>String(e!=null?e:"").replace(/[&<>"']/g,s=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[s])),O=typeof window.teacherGetWeightConfig=="function"?window.teacherGetWeightConfig:(()=>({avg:60,exc:70,pass:70,total:200})),L=typeof window.getCurrentUser=="function"?window.getCurrentUser:(()=>{var e;return((e=window.Auth)==null?void 0:e.currentUser)||null}),P=typeof window.normalizeSubject=="function"?window.normalizeSubject:(e=>String(e||"").trim()),D=typeof window.sortSubjects=="function"?window.sortSubjects:((e,s)=>String(e||"").localeCompare(String(s||""),"zh-Hans-CN")),U=typeof window.formatRankDisplay=="function"?window.formatRankDisplay:((e,s,a="school",n=!1)=>`${n?`${(i(e,0)*100).toFixed(2)}%`:i(e,0).toFixed(2)} <span style="font-size:0.9em; color:#94a3b8">(${s})</span>`),m={cardsSignature:"",cardsHtml:"",comparisonSignature:"",comparisonHtml:"",townshipDataRef:null,townshipAveragesRef:null,townshipSignature:"",townshipHtml:"",townshipQuickNavHtml:"",townshipAnchors:[]};function ie(){var n;const e=window.Grade9PoliticsReferenceRuntime,s=typeof window.getTeacherAnalysisDisplaySubjects=="function"?window.getTeacherAnalysisDisplaySubjects():[],a=(n=e==null?void 0:e.getSummary)==null?void 0:n.call(e);!e||typeof e.ensureSummary!="function"||!s.some(l=>P(l)==="政治")||Array.isArray(a==null?void 0:a.referenceSchools)&&a.referenceSchools.length||window.__TEACHER_POLITICS_REFERENCE_PROMISE__||(window.__TEACHER_POLITICS_REFERENCE_PROMISE__=Promise.resolve(e.ensureSummary()).then(l=>{var u;if(!Array.isArray(l==null?void 0:l.referenceSchools)||!l.referenceSchools.length)return;typeof window.calculateTeacherTownshipRanking=="function"&&window.calculateTeacherTownshipRanking({force:!0,teacherMetricScope:"admin"});const c=document.getElementById("teacher-township-ranking");(u=c==null?void 0:c.classList)!=null&&u.contains("active")&&J()}).catch(l=>console.warn("[teacher-township] 政治整理表学校参考读取失败:",(l==null?void 0:l.message)||l)).finally(()=>{window.__TEACHER_POLITICS_REFERENCE_PROMISE__=null}))}function q(e,s=""){const a=[String(s||"")];return Object.keys(e||{}).sort().forEach(n=>{a.push(`T:${n}`),Object.keys(e[n]||{}).sort(D).forEach(l=>{const c=e[n][l]||{};a.push([l,c.classesText||c.classes||"",c.studentCount,c.avg,c.avgValue,c.fairScore,c.fairRank,c.leagueScoreRaw,c.leagueScore,c.baselineAdjustment,c.baselineCoverageText,c.excellentRate,c.passRate,c.lowRate,c.conversionScore,c.conversionAdjustment,c.focusSummary,c.sampleStabilityText,c.teacherContinuityText].join("|"))})}),a.join("::")}function I(){return typeof window.getVisibleTeacherStats=="function"?window.getVisibleTeacherStats():window.TEACHER_STATS||{}}function re(e){return typeof window.getVisibleSubjectsForTeacherUser=="function"?window.getVisibleSubjectsForTeacherUser(e):null}function V(e){const s=i(e==null?void 0:e.fairScore,(e==null?void 0:e.finalScore)||0),a=i(e==null?void 0:e.baselineAdjustment,0);return s>=85&&a>=0?{class:"performance-excellent",text:"优秀"}:s>=75?{class:"performance-good",text:"良好"}:s>=65?{class:"performance-average",text:"稳健"}:{class:"performance-poor",text:"待改进"}}function G(e,s,a="",n="guest"){const l=[];Object.keys(e||{}).forEach(d=>{Object.keys(e[d]||{}).forEach(g=>{var v,o;const h=e[d][g],y=V(h),r=((o=(v=s==null?void 0:s[d])==null?void 0:v[g])==null?void 0:o.rank)||"-";l.push({id:`${d}-${g}`,name:d,subject:g,classes:h.classesText||h.classes||"",avg:h.avg,fairScore:i(h.fairScore,0).toFixed(1),leagueScoreRaw:i(h.leagueScoreRaw,0).toFixed(1),leagueScore:i(h.leagueScore,0).toFixed(1),baselineAdjustment:k(h.baselineAdjustment,1),baselineCoverage:h.baselineCoverageText||"0%",sampleSummary:h.sampleSummary||"共同样本待识别",sampleStability:h.sampleStabilityText||"0%",conversionSummary:h.conversionSummary||"暂无转化样本",conversionScore:i(h.conversionScore,50).toFixed(1),excRate:x(h.excellentRate,1),passRate:x(h.passRate,1),lowRate:x(h.lowRate,1),excScore:A(g,h).excText,passScore:A(g,h).passText,lowScore:A(g,h).lowText,focusSummary:h.focusSummary||"培优0 / 临界0 / 辅差0",count:h.studentCount,rank:r,badgeClass:y.class,badgeText:y.text})})});const c=String(a||"").replace(/\s+/g,"").toLowerCase(),u=d=>{if(!((n==="teacher"||n==="class_teacher")&&c))return!1;const g=String(d||"").replace(/\s+/g,"").toLowerCase();return g===c||g.startsWith(`${c}(`)||g.startsWith(`${c}（`)};return l.forEach(d=>{d.isMine=u(d.name)}),l.sort((d,g)=>{if(d.isMine!==g.isMine)return d.isMine?-1:1;const h=i(g.fairScore,0)-i(d.fairScore,0);if(h!==0)return h;const y=i(g.leagueScore,0)-i(d.leagueScore,0);return y!==0?y:String(d.name||"").localeCompare(String(g.name||""),"zh-Hans-CN")}),l}function X(){const e=document.getElementById("teacherCardsContainer"),s=L(),a=(s==null?void 0:s.role)||"guest",n=a==="teacher"||a==="class_teacher",l=I(),c=window.TEACHER_TOWNSHIP_RANKINGS||{},u=G(l,c,(s==null?void 0:s.name)||"",a);try{if(window.Alpine&&typeof window.Alpine.store=="function"){const r=window.Alpine.store("teacherData");r&&(r.list=u)}}catch(r){console.warn("teacherData store update skipped:",r)}if(!e)return;if(!u.length){e.innerHTML=n?`
                <div style="grid-column:1/-1; text-align:center; color:#64748b; padding:24px;">
                    暂未匹配到您的任课成绩数据，请联系教务同步最新任课表，或自助提交任课变更申请。
                    <div style="margin-top:12px;">
                        <button type="button" class="btn btn-primary" data-ui-action="open-teacher-change-submit">申请变更任课</button>
                    </div>
                </div>
            `:`
                <div style="grid-column:1/-1; text-align:center; color:#999; padding:20px;">
                    暂无教师数据，请先完成任课表同步和成绩导入。
                    <div style="margin-top:10px;">
                        <button class="btn btn-orange" data-open-teacher-sync>去同步任课表</button>
                    </div>
                </div>
            `;return}const d=q(l,[a,(s==null?void 0:s.name)||"",Object.keys(c||{}).sort().join("|")].join("|"));if(m.cardsSignature===d&&m.cardsHtml){(e.dataset.teacherCardsSignature!==d||!e.querySelector(".teacher-card"))&&(e.innerHTML=m.cardsHtml,e.dataset.teacherCardsSignature=d);return}const g=n?u.filter(r=>r.isMine):[],y=(g.length?`<div class="teacher-personal-banner">
                <div><strong>我的执教速览</strong> ${g.map(r=>`${t(r.subject)}（${t(r.classes)}班 · 均分${t(r.avg)} · 镇排${t(r.rank)}）`).join(" / ")}</div>
                <div class="teacher-personal-banner__actions">
                    <button type="button" class="btn btn-primary" ${uiDeclaredAttrs("click","showTeacherDetails",g[0].name,g[0].subject)}>我的详情</button>
                    <button type="button" class="btn btn-gray" data-ui-action="switch-tab" data-ui-value="student-details">本班明细</button>
                    <button type="button" class="btn btn-gray" data-ui-action="switch-tab" data-ui-value="marginal-push">临界生</button>
                    <button type="button" class="btn btn-gray" data-ui-action="switch-tab" data-ui-value="progress-analysis">进退步</button>
                    <button type="button" class="btn btn-gray" data-ui-action="open-teacher-change-submit">变更任课</button>
                </div>
            </div>`:"")+u.map(r=>`
            <div class="teacher-card"${r.isMine?' style="border:2px solid var(--primary);box-shadow:0 4px 14px rgba(37,99,235,0.12);"':""}>
                <div class="teacher-header">
                    <div>
                        <div class="teacher-name">${t(r.name)} - ${t(r.subject)}${r.isMine?' <span style="display:inline-block;margin-left:4px;padding:1px 6px;border-radius:999px;background:#dbeafe;color:#1d4ed8;font-size:11px;font-weight:600;vertical-align:middle;">我的任课</span>':""}</div>
                        <div class="teacher-classes">${t(r.classes)}班</div>
                    </div>
                    <div class="performance-badge ${t(r.badgeClass)}">${t(r.badgeText)}</div>
                </div>
                <div class="teacher-stats">
                    <div class="stat-item">
                        <div class="stat-value">${t(r.avg)}</div>
                        <div class="stat-label">均分</div>
                    </div>
                    <div class="stat-item">
                        <div class="stat-value">${t(r.leagueScoreRaw)}</div>
                        <div class="stat-label">联考赋分</div>
                    </div>
                    <div class="stat-item">
                        <div class="stat-value">${t(r.fairScore)}</div>
                        <div class="stat-label">质量分</div>
                    </div>
                </div>
                <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap; font-size:12px; color:#475569; margin-bottom:8px; padding:0 10px;">
                    <span>优(≥${t(r.excScore)}) ${t(r.excRate)} · 及(≥${t(r.passScore)}) ${t(r.passRate)} · 低(&lt;${t(r.lowScore)}) ${t(r.lowRate)}</span>
                    <span>镇排: <strong style="color:var(--primary)">${t(r.rank)}</strong></span>
                </div>
                <div style="display:flex; justify-content:space-between; gap:8px; font-size:12px; color:#64748b; margin-bottom:6px; padding:0 10px;">
                    <span>基线校正 ${t(r.baselineAdjustment)} · 覆盖 ${t(r.baselineCoverage)}</span>
                    <span>稳定 ${t(r.sampleStability)} · 转化 ${t(r.conversionScore)}</span>
                </div>
                <div style="display:flex; justify-content:space-between; gap:8px; font-size:12px; color:#64748b; margin-bottom:14px; padding:0 10px;">
                    <span>${t(r.sampleSummary)}</span>
                    <span>${t(r.focusSummary)} · ${t(r.conversionSummary)}</span>
                </div>
                <button class="view-details-btn" ${uiDeclaredAttrs("click","showTeacherDetails",r.name,r.subject)}>查看详情</button>
            </div>
        `).join("");m.cardsSignature=d,m.cardsHtml=y,e.dataset.teacherCardsSignature=d,e.innerHTML=y;try{typeof window.renderTeacherHighlights=="function"&&window.renderTeacherHighlights()}catch(r){console.warn("[teacher-cards] 本次要点渲染失败（不影响卡片）:",r)}}function J(){const e=L(),s=(e==null?void 0:e.role)||"guest",a=s==="teacher"||s==="class_teacher"?re(e):null,n=document.getElementById("teacher-township-ranking-container"),l=document.getElementById("side-nav-teacher-ranks-container");if(!n)return;ie(),typeof window.calculateTeacherTownshipRanking=="function"&&window.calculateTeacherTownshipRanking({teacherMetricScope:"admin"});const c=window.TOWNSHIP_RANKING_DATA;if(!c||!Object.keys(c).length){l&&(l.innerHTML=""),n.innerHTML='<div class="analysis-empty-state">暂无教师乡镇排名数据</div>';return}const u=typeof window.getTeacherAnalysisDisplaySubjects=="function"?window.getTeacherAnalysisDisplaySubjects():window.SUBJECTS||[],d=window.TEACHER_TOWNSHIP_AVERAGES||{},g=a instanceof Set?Array.from(a).map(p=>P(p)).sort().join("|"):"",h=[s,(e==null?void 0:e.name)||"",window.MY_SCHOOL||"",g,u.map(p=>P(p)).join("|")].join("::"),y=p=>{l&&(l.innerHTML="",(p||[]).forEach(({subject:f,subjectLabel:$,anchorId:w})=>{const b=document.createElement("a");b.className="side-nav-sub-link",b.innerText=$||f,b.onclick=()=>{typeof window.scrollToSubAnchor=="function"&&window.scrollToSubAnchor(w,b)},l.appendChild(b)}))},r=()=>{n.querySelectorAll("[data-rank-anchor]").forEach(p=>{p.addEventListener("click",()=>{var $;const f=p.getAttribute("data-rank-anchor");if(typeof window.scrollToSubAnchor=="function"){window.scrollToSubAnchor(f,p);return}($=document.getElementById(f))==null||$.scrollIntoView({behavior:"smooth",block:"start"})})})};if(m.townshipDataRef===c&&m.townshipAveragesRef===d&&m.townshipSignature===h&&m.townshipHtml){y(m.townshipAnchors),n.innerHTML=m.townshipQuickNavHtml+m.townshipHtml,r();return}const v=p=>{const f=(p||[]).filter(C=>C.type==="school"&&i(C.studentCount,0)>0),$=f.length?f:(p||[]).filter(C=>i(C.studentCount,0)>0);let w=0,b=0,_=0,M=0;return $.forEach(C=>{const F=i(C.studentCount,0);F<=0||(w+=F,b+=i(C.avg,0)*F,_+=i(C.excellentRate,0)*F,M+=i(C.passRate,0)*F)}),w<=0?null:{avg:b/w,excRate:_/w,passRate:M/w,count:w,source:f.length?"ranking-schools":"ranking-rows"}},o=(p,f)=>{const $=i(p,NaN),w=i(f,NaN);if(!Number.isFinite($)||!Number.isFinite(w)||Math.abs(w)<1e-9)return{text:"—",value:null};const b=($-w)/w*100;return{text:`${b>=0?"+":""}${b.toFixed(2)}%`,value:b}},T=p=>!p||p.value===null?"rank-muted":p.value>=0?"positive-percent":"negative-percent",E=[],N=(p,f)=>{const $=(f||[]).filter(w=>w.type==="teacher").slice().sort((w,b)=>i(w.rankAvg,99999)-i(b.rankAvg,99999)).slice(0,8);return $.length?`
                <div class="teacher-township-quick-view" aria-label="${t(p)}教师排名速览">
                    ${$.map(w=>`
                        <div class="teacher-township-quick-card">
                            <strong>${t(w.name)}</strong>
                            <span>均分镇排 ${t(w.rankAvg)}</span>
                            <span>优秀率 ${t(w.rankExc)}</span>
                            <span>及格率 ${t(w.rankPass)}</span>
                        </div>
                    `).join("")}
                </div>
            `:""};let R="";if(u.forEach(p=>{var F;if(a&&a.size>0&&!a.has(P(p)))return;const f=(F=window.TOWNSHIP_RANKING_DATA)==null?void 0:F[p];if(!(f!=null&&f.length))return;const $=typeof window.getConfiguredDisplaySubjectLabel=="function"?window.getConfiguredDisplaySubjectLabel(p):p,w=typeof window.getConfiguredDisplaySubjectNotice=="function"?window.getConfiguredDisplaySubjectNotice(p):"",b=d[p]||v(f);let _="";f.forEach(S=>{const oe=o(S.avg,b==null?void 0:b.avg),se=o(S.excellentRate,b==null?void 0:b.excRate),ae=o(S.passRate,b==null?void 0:b.passRate),de=S.type==="teacher"?"text-blue":"",pe=S.type==="teacher"?"analysis-row-emphasis":"",ue=S.type==="teacher"?"analysis-row-badge analysis-row-badge-teacher":"analysis-row-badge analysis-row-badge-school",ge=S.type==="teacher"?"教师":"学校";_+=`
                    <tr class="${pe}">
                        <td data-label="教师/学校" class="${de}">${t(S.name)}</td>
                        <td data-label="类型"><span class="${ue}">${ge}</span></td>
                        <td data-label="平均分">${U(S.avg,S.rankAvg,"teacher")}</td>
                        <td data-label="与镇均比" class="${T(oe)}">${t(oe.text)}</td>
                        <td data-label="镇排"><span class="teacher-rank-badge" aria-label="均分镇排 ${t(S.rankAvg)}">${t(S.rankAvg)}</span></td>
                        <td data-label="优秀率">${U(S.excellentRate,S.rankExc,"teacher",!0)}</td>
                        <td data-label="与镇均比" class="${T(se)}">${t(se.text)}</td>
                        <td data-label="镇排"><span class="teacher-rank-badge" aria-label="优秀率镇排 ${t(S.rankExc)}">${t(S.rankExc)}</span></td>
                        <td data-label="及格率">${U(S.passRate,S.rankPass,"teacher",!0)}</td>
                        <td data-label="与镇均比" class="${T(ae)}">${t(ae.text)}</td>
                        <td data-label="镇排"><span class="teacher-rank-badge" aria-label="及格率镇排 ${t(S.rankPass)}">${t(S.rankPass)}</span></td>
                    </tr>
                `});const M=`rank-anchor-${p}`;E.push({subject:p,anchorId:M,count:f.length});const C=A(p,null);R+=`
                <div id="${M}" class="anchor-target analysis-anchor-panel analysis-generated-panel">
                    <div class="sub-header analysis-section-head analysis-generated-header">
                        <span title="${t(w)}">${t($)} 教师乡镇排名</span>
                        <span class="analysis-generated-meta">
                            <span class="analysis-table-tag">共 ${t(f.length)} 条</span>
                            <span class="analysis-table-tag">含外校整体数据</span>
                        </span>
                    </div>
                    <div class="analysis-generated-note">${t(w||"教师与学校数据同表展示，便于对照镇均水平、乡镇排名和学科整体波动。")}</div>
                    ${N(p,f)}
                    <div class="table-wrap analysis-table-shell">
                        <table class="comparison-table analysis-generated-table">
                            <thead>
                                <tr>
                                    <th>教师/学校</th>
                                    <th>类型</th>
                                    <th>平均分</th>
                                    <th>与镇均比</th>
                                    <th>镇排</th>
                                    <th>优秀率${C.excText!=="-"?`<div style="font-size:11px; font-weight:500; color:#64748b;">≥${t(C.excText)}分</div>`:""}</th>
                                    <th>与镇均比</th>
                                    <th>镇排</th>
                                    <th>及格率${C.passText!=="-"?`<div style="font-size:11px; font-weight:500; color:#64748b;">≥${t(C.passText)}分</div>`:""}</th>
                                    <th>与镇均比</th>
                                    <th>镇排</th>
                                </tr>
                            </thead>
                            <tbody>${_}</tbody>
                        </table>
                    </div>
                </div>
            `}),!R){l&&(l.innerHTML=""),n.innerHTML='<div class="analysis-empty-state">当前角色下暂无可见学科的教师乡镇排名数据</div>';return}const z=E.length?`<div class="teacher-township-jumpbar analysis-generated-panel">
                    <div>
                        <strong>教师乡镇排名快速查看</strong>
                        <span>点击学科直接定位，无需逐屏查找。</span>
                    </div>
                    <div class="teacher-township-jumpbar-links">
                        ${E.map(p=>`<button type="button" data-rank-anchor="${t(p.anchorId)}">${t(p.subject)}<em>${t(p.count)}</em></button>`).join("")}
                    </div>
                </div>`:"";l&&y(E.map(p=>({...p,subjectLabel:typeof window.getConfiguredDisplaySubjectLabel=="function"?window.getConfiguredDisplaySubjectLabel(p.subject):p.subject}))),m.townshipDataRef=c,m.townshipAveragesRef=d,m.townshipSignature=h,m.townshipHtml=R,m.townshipQuickNavHtml=z,m.townshipAnchors=E.map(p=>({...p,subjectLabel:typeof window.getConfiguredDisplaySubjectLabel=="function"?window.getConfiguredDisplaySubjectLabel(p.subject):p.subject})),n.innerHTML=z+R,r()}function j(e,s="暂无"){const a=(e||[]).slice(0,8);return a.length?a.map(n=>`${n.name}${n.className?`(${n.className})`:""}${Number.isFinite(n.score)?` ${n.score}`:""}`).join("、"):s}const B={excellentEdges:{label:"培优",title:"培优边缘生",color:"#0f766e",empty:"暂无培优边缘生"},passEdges:{label:"临界",title:"及格临界生",color:"#1d4ed8",empty:"暂无及格临界生"},lowRisk:{label:"辅差",title:"辅差关注生",color:"#b45309",empty:"暂无辅差关注生"}};function he(e){return t(JSON.stringify(String(e||"")))}function W(e,s,a,n){var u;const l=B[a]||B.passEdges,c=((u=n==null?void 0:n.focusTargets)==null?void 0:u[a])||[];return`
            <button
                type="button"
                class="teacher-focus-chip"
                data-teacher="${t(e)}"
                data-subject="${t(s)}"
                data-focus-type="${t(a)}"
                ${uiDeclaredAttrs("click","showTeacherFocusTargetsFromButton","$this")}
                title="点击查看${t(l.title)}名单和班级"
                style="border:1px solid ${l.color}; color:${l.color}; background:#fff; border-radius:999px; padding:3px 8px; font-size:12px; font-weight:800; cursor:pointer; margin:2px;"
            >${t(l.label)} ${c.length}</button>
        `}function Y(e,s,a){var l,c,u;const n=[`培优: ${(((l=a.focusTargets)==null?void 0:l.excellentEdges)||[]).slice(0,6).map(d=>`${d.name}(${d.className||"-"}/${d.score})`).join("、")||"暂无"}`,`临界: ${(((c=a.focusTargets)==null?void 0:c.passEdges)||[]).slice(0,6).map(d=>`${d.name}(${d.className||"-"}/${d.score})`).join("、")||"暂无"}`,`辅差: ${(((u=a.focusTargets)==null?void 0:u.lowRisk)||[]).slice(0,6).map(d=>`${d.name}(${d.className||"-"}/${d.score})`).join("、")||"暂无"}`].join(" | ");return`
            <div title="${t(n)}" style="display:flex; align-items:center; justify-content:center; gap:3px; flex-wrap:wrap;">
                ${W(e,s,"excellentEdges",a)}
                ${W(e,s,"passEdges",a)}
                ${W(e,s,"lowRisk",a)}
            </div>
        `}function K(e,s,a){var h,y;const n=I(),l=(h=n==null?void 0:n[e])==null?void 0:h[s],c=B[a]||B.passEdges,u=Array.isArray((y=l==null?void 0:l.focusTargets)==null?void 0:y[a])?l.focusTargets[a]:[],d=`${e} / ${s} · ${c.title}`,g=u.length?`
            <div style="text-align:left;">
                <div style="margin-bottom:10px; color:#64748b; font-size:13px;">共 ${u.length} 人。点击姓名可跳转到学生成绩单，便于继续查看个人成绩、排名和家校材料。</div>
                <div class="table-wrap analysis-table-shell" style="max-height:55vh; overflow:auto;">
                    <table class="analysis-generated-table" style="width:100%; font-size:13px;">
                        <thead><tr><th>班级</th><th>姓名</th><th>当前分</th><th>差距</th><th>操作</th></tr></thead>
                        <tbody>
                            ${u.map(r=>{const v=Number.isFinite(r.gap)?Math.abs(r.gap).toFixed(1):"-",o=r.school||window.MY_SCHOOL||"";return`
                                    <tr>
                                        <td>${t(r.className||"-")}</td>
                                        <td><strong>${t(r.name||"-")}</strong></td>
                                        <td>${Number.isFinite(r.score)?t(r.score):"-"}</td>
                                        <td>${v}</td>
                                        <td>
                                            <button type="button" class="btn btn-sm btn-blue"
                                                ${uiDeclaredAttrs("click","openStudentSubjectDialogOrJump",String(r.name||""),String(o||""),String(r.className||""),String(s||""),{focusLabel:String(c.title||""),gap:Number.isFinite(r.gap)?Number(r.gap):null})}>
                                                查看${t(s)}情况
                                            </button>
                                        </td>
                                    </tr>
                                `}).join("")}
                        </tbody>
                    </table>
                </div>
            </div>
        `:`<div style="padding:24px; color:#64748b;">${t(c.empty)}</div>`;window.Swal&&typeof window.Swal.fire=="function"?window.Swal.fire({title:t(d),html:g,width:760,confirmButtonText:"关闭",confirmButtonColor:c.color}):window.UI.alert(`${d}
${u.map(r=>{var v;return`${r.className||"-"} ${r.name||"-"} ${(v=r.score)!=null?v:"-"}`}).join(`
`)||c.empty}`)}function ce(e,s,a,n,l){if(typeof window.openStudentSubjectDialog=="function")return window.openStudentSubjectDialog(e,s,a,n,l);if(typeof window.jumpToStudent=="function")return window.jumpToStudent(e,s,a)}function le(e){e&&K(e.dataset.teacher||"",e.dataset.subject||"",e.dataset.focusType||"passEdges")}function Q(){const e=document.getElementById("teacherComparisonTable"),s=I();if(!e)return;if(!Object.keys(s).length){e.innerHTML=`
                <tbody>
                    <tr>
                        <td colspan="14">
                            <div class="analysis-empty-state">暂无教师统计数据</div>
                        </td>
                    </tr>
                </tbody>
            `;return}const a=q(s,["comparison",window.innerWidth<=860?"mobile":"desktop"].join("|"));if(m.comparisonSignature===a&&m.comparisonHtml){e.dataset.teacherComparisonSignature!==a&&(e.classList.add("comparison-table"),e.innerHTML=m.comparisonHtml,e.dataset.teacherComparisonSignature=a,typeof window.refreshResponsiveMobileTables=="function"&&window.refreshResponsiveMobileTables(e.closest(".section")||e));return}const n={};Object.keys(s).forEach(u=>{Object.keys(s[u]||{}).forEach(d=>{n[d]||(n[d]=[]),n[d].push({teacher:u,data:s[u][d]})})});let c=`
            <thead>
                <tr>
                    <th rowspan="2">教师</th>
                    <th rowspan="2">班级</th>
                    <th rowspan="2">实考</th>
                    <th rowspan="2">共同样本</th>
                    <th rowspan="2">样本变动</th>
                    <th rowspan="2">均分</th>
                    <th rowspan="2" title="按系统现有两率一分标准折算，同校同学科比较">联考赋分(${O().total})</th>
                    <th rowspan="2" title="按最近一次历史考试的匹配学生做超预期修正，范围约 ±20">基线校正</th>
                    <th colspan="3" style="background:#dcfce7; color:#166534;">三率指标</th>
                    <th rowspan="2">转化分</th>
                    <th rowspan="2">重点学生</th>
                    <th rowspan="2" style="background:#fef3c7; color:#92400e;">教学质量分</th>
                </tr>
                <tr>
                    <th>优秀率</th>
                    <th>及格率</th>
                    <th>低分率</th>
                </tr>
            </thead>
            <tbody>
        `;Object.keys(n).sort(D).forEach(u=>{var y,r;const d=((r=(y=n[u])==null?void 0:y[0])==null?void 0:r.data)||null,g=A(u,d),h=g.excText!=="-"||g.passText!=="-"?`<span style="margin-left:12px; font-weight:500; font-size:12px; color:#475569;">本次划线：优秀 ≥ ${t(g.excText)}分 · 及格 ≥ ${t(g.passText)}分 · 低分 &lt; ${t(g.lowText)}分</span>`:"";c+=`<tr style="background:#f1f5f9; font-weight:bold; color:#64748b;"><td colspan="14" style="text-align:left; padding-left:15px;">${t(u)}${h}</td></tr>`,n[u].sort((v,o)=>i(o.data.fairScore,0)-i(v.data.fairScore,0)).forEach(v=>{var $;const o=v.data,T=A(u,o),E=i(o.baselineAdjustment,0)>=0?"text-green":"text-red",N=i(o.lowRate,0)>=.12?"color:#dc2626; font-weight:700;":"color:#334155;",R=o.sampleWarning?"color:#b45309; font-weight:700;":"color:#334155;",z=`基线覆盖 ${o.baselineCoverageText||"0%"}；预计均分 ${i(o.expectedAvg,0).toFixed(2)}；预计优率 ${x(o.expectedExcellentRate,1)}；预计及格率 ${x(o.expectedPassRate,1)}；预计低分率 ${x(o.expectedLowRate,1)}；任课连续性 ${o.teacherContinuityText||"任课连续"}${o.baselineExamId?`；基线 ${o.baselineExamId}`:""}`,p=(o.previousSampleCount||0)>0?`新增 ${o.addedSampleCount||0} / 缺考退出 ${o.exitedSampleCount||0}`:"暂无基线",f=`${i(o.conversionScore,50).toFixed(1)}${i(o.conversionAdjustment,0)?` (${k(o.conversionAdjustment,1)})`:""}`;c+=`
                        <tr>
                            <td><strong>${t(v.teacher)}</strong></td>
                            <td>${t(o.classesText||o.classes||"-")}</td>
                            <td>${t(o.studentCount)}</td>
                            <td title="${t(o.sampleDetailText||"")}" style="${R}">
                                <div>${t((o.previousSampleCount||0)>0?o.commonSampleCount||0:"—")}</div>
                                <div style="font-size:11px; color:#64748b;">稳定 ${t((o.previousSampleCount||0)>0?o.sampleStabilityText||"0%":"待历史样本")}</div>
                            </td>
                            <td title="${t(o.sampleDetailText||"")}" style="${R}">
                                <div>${t(p)}</div>
                                <div style="font-size:11px; color:#64748b;">上次 ${t(o.previousSampleCount||0)}</div>
                            </td>
                            <td style="font-weight:700;">${t(o.avg)}</td>
                            <td title="${t(`均分赋分 ${i(o.ratedAvg,0).toFixed(1)}，优率赋分 ${i(o.ratedExc,0).toFixed(1)}，及格赋分 ${i(o.ratedPass,0).toFixed(1)}`)}">
                                <div style="font-weight:700; color:#0369a1;">${i(o.leagueScoreRaw,0).toFixed(1)}</div>
                                <div style="font-size:11px; color:#64748b;">折算 ${i(o.leagueScore,0).toFixed(1)} / 100</div>
                            </td>
                            <td class="${E}" title="${t(z)}" style="font-weight:700;">
                                <div>${k(o.baselineAdjustment,1)}</div>
                                <div style="font-size:11px; color:#64748b;">覆盖 ${t(o.baselineCoverageText||"0%")}</div>
                            </td>
                            <td>
                                <div style="font-weight:700;">${x(o.excellentRate,1)}</div>
                                <div style="font-size:11px; color:#64748b;">≥${t(T.excText)}分</div>
                            </td>
                            <td>
                                <div style="font-weight:700;">${x(o.passRate,1)}</div>
                                <div style="font-size:11px; color:#64748b;">≥${t(T.passText)}分</div>
                            </td>
                            <td style="${N}">
                                <div>${x(o.lowRate,1)}</div>
                                <div style="font-size:11px; color:#64748b; font-weight:500;">&lt;${t(T.lowText)}分</div>
                            </td>
                            <td title="${t(`${o.conversionSummary||"暂无转化样本"}；${(($=o.conversionMetrics)==null?void 0:$.detail)||""}`)}" style="font-size:12px;">
                                <div style="font-weight:700; color:#0369a1;">${f}</div>
                                <div style="font-size:11px; color:#64748b;">${t(o.conversionSummary||"暂无转化")}</div>
                            </td>
                            <td style="font-size:12px;">${Y(v.teacher,u,o)}</td>
                            <td style="background:#fffbeb; font-weight:800; color:#b45309; font-size:1.1em;">
                                <div>${i(o.fairScore,0).toFixed(1)}</div>
                                <div style="font-size:11px; color:#92400e;">同科第 ${t(o.fairRank||"-")} 名</div>
                            </td>
                        </tr>
                    `})}),c+="</tbody>",m.comparisonSignature=a,m.comparisonHtml=c,e.dataset.teacherComparisonSignature=a,e.classList.add("comparison-table"),e.innerHTML=c,typeof window.refreshResponsiveMobileTables=="function"&&window.refreshResponsiveMobileTables(e.closest(".section")||e)}function Z(){typeof window.ensureLazySectionLoaded=="function"&&window.ensureLazySectionLoaded("teacherModal");const e=document.getElementById("teacherModal");return e&&document.body&&e.parentElement!==document.body&&document.body.appendChild(e),e}function ee(){if(window.__TEACHER_ANALYSIS_MODAL_BOUND__)return!0;const e=Z(),s=document.getElementById("closeModal");return!e||!s?!1:(s.addEventListener("click",()=>{const a=document.getElementById("teacherModal");a&&(a.style.display="none")}),window.addEventListener("click",a=>{const n=document.getElementById("teacherModal");n&&a.target===n&&(n.style.display="none")}),window.__TEACHER_ANALYSIS_MODAL_BOUND__=!0,!0)}function te(e,s){var $,w,b,_;const a=I(),n=a[e]?a[e][s]:null;if(!n){window.UI&&window.UI.toast("当前筛选范围下暂无该教师该学科数据","warning");return}ee();const l=Z(),c=document.getElementById("modalSubjectTable"),u=document.getElementById("modalAvgProgress");if(!l||!c||!u)return;const d=document.getElementById("modalTeacherName"),g=document.getElementById("modalAvgScore"),h=document.getElementById("modalExcellentRate"),y=document.getElementById("modalPassRate"),r=document.getElementById("modalAvgComparison");d&&(d.textContent=`${e} - ${s} 教学详情`),g&&(g.textContent=n.avg),h&&(h.textContent=x(n.excellentRate,1)),y&&(y.textContent=x(n.passRate,1));const v=i(n.expectedAvg,NaN),o=i(n.avgValue,NaN),T=Number.isFinite(v)&&v>0&&Number.isFinite(o),E=T?(o-v)/v*100:null;r&&(r.textContent=T?`${E>=0?"+":""}${E.toFixed(1)}%`:"—");const N=T?Math.min(Math.max(50+E,0),100):50;u.style.width=`${N}%`,u.className=T?E>=0?"progress-good":"progress-poor":"progress-neutral",u.style.backgroundColor=T?E>=0?"#22c55e":"#ef4444":"#94a3b8";const R=c.querySelector("thead"),z=c.querySelector("tbody"),p=A(s,n);R&&(R.innerHTML=`
                <tr>
                    <th>学科</th>
                    <th>实际均分</th>
                    <th>预计均分</th>
                    <th>优秀率(实/预)<div style="font-size:11px; font-weight:500; color:#64748b;">≥${t(p.excText)}分</div></th>
                    <th>及格率(实/预)<div style="font-size:11px; font-weight:500; color:#64748b;">≥${t(p.passText)}分</div></th>
                    <th>低分率(实/预)<div style="font-size:11px; font-weight:500; color:#64748b;">&lt;${t(p.lowText)}分</div></th>
                    <th>基线校正</th>
                </tr>
            `),z&&(z.innerHTML=`
                <tr>
                    <td>${t(s)}</td>
                    <td>${i(n.avgValue,0).toFixed(2)}</td>
                    <td>${i(n.expectedAvg,0).toFixed(2)}</td>
                    <td>${x(n.excellentRate,1)} / ${x(n.expectedExcellentRate,1)}</td>
                    <td>${x(n.passRate,1)} / ${x(n.expectedPassRate,1)}</td>
                    <td>${x(n.lowRate,1)} / ${x(n.expectedLowRate,1)}</td>
                    <td class="${i(n.baselineAdjustment,0)>=0?"positive-percent":"negative-percent"}">${k(n.baselineAdjustment,1)}</td>
                </tr>
            `);let f=document.getElementById("teacherModalExtra");!f&&c.parentNode&&(f=document.createElement("div"),f.id="teacherModalExtra",f.style.marginBottom="16px",c.parentNode.insertBefore(f,c)),f&&(f.innerHTML=`
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(160px, 1fr)); gap:12px; margin-bottom:14px;">
                    <div class="bg-gray-50" style="padding:12px; border-radius:12px;">
                        <div style="font-size:12px; color:#64748b;">联考赋分</div>
                        <div style="font-size:22px; font-weight:800; color:#0f172a;">${i(n.leagueScoreRaw,0).toFixed(1)}</div>
                        <div style="font-size:12px; color:#64748b;">折算 ${i(n.leagueScore,0).toFixed(1)} / 100</div>
                    </div>
                    <div class="bg-gray-50" style="padding:12px; border-radius:12px;">
                        <div style="font-size:12px; color:#64748b;">基线校正</div>
                        <div style="font-size:22px; font-weight:800; color:${i(n.baselineAdjustment,0)>=0?"#15803d":"#dc2626"};">${k(n.baselineAdjustment,1)}</div>
                        <div style="font-size:12px; color:#64748b;">覆盖 ${t(n.baselineCoverageText||"0%")}</div>
                    </div>
                    <div class="bg-gray-50" style="padding:12px; border-radius:12px;">
                        <div style="font-size:12px; color:#64748b;">教学质量分</div>
                        <div style="font-size:22px; font-weight:800; color:#b45309;">${i(n.fairScore,0).toFixed(1)}</div>
                        <div style="font-size:12px; color:#64748b;">同科第 ${t(n.fairRank||"-")} 名</div>
                    </div>
                    <div class="bg-gray-50" style="padding:12px; border-radius:12px;">
                        <div style="font-size:12px; color:#64748b;">置信 / 工作量</div>
                        <div style="font-size:22px; font-weight:800; color:#0f172a;">${i(n.confidenceFactor,1).toFixed(2)}</div>
                        <div style="font-size:12px; color:#64748b;">工作量修正 ${k(n.workloadAdjustment,1)}</div>
                    </div>
                    <div class="bg-gray-50" style="padding:12px; border-radius:12px;">
                        <div style="font-size:12px; color:#64748b;">共同样本</div>
                        <div style="font-size:22px; font-weight:800; color:${n.sampleWarning?"#b45309":"#0f172a"};">${t((n.previousSampleCount||0)>0?n.commonSampleCount||0:"—")}</div>
                        <div style="font-size:12px; color:#64748b;">稳定 ${t((n.previousSampleCount||0)>0?n.sampleStabilityText||"0%":"待历史样本")}</div>
                    </div>
                    <div class="bg-gray-50" style="padding:12px; border-radius:12px;">
                        <div style="font-size:12px; color:#64748b;">样本变动</div>
                        <div style="font-size:22px; font-weight:800; color:${n.sampleWarning?"#b45309":"#0f172a"};">${t((n.previousSampleCount||0)>0?n.sampleShiftCount||0:"—")}</div>
                        <div style="font-size:12px; color:#64748b;">${t((n.previousSampleCount||0)>0?`新增 ${n.addedSampleCount||0} · 缺考退出 ${n.exitedSampleCount||0}`:"暂无基线样本")}</div>
                    </div>
                    <div class="bg-gray-50" style="padding:12px; border-radius:12px;">
                        <div style="font-size:12px; color:#64748b;">转化分</div>
                        <div style="font-size:22px; font-weight:800; color:#0369a1;">${i(n.conversionScore,50).toFixed(1)}</div>
                        <div style="font-size:12px; color:#64748b;">${t(n.conversionSummary||"暂无转化样本")}${i(n.conversionAdjustment,0)?` · 调整 ${k(n.conversionAdjustment,1)}`:""}</div>
                    </div>
                    <div class="bg-gray-50" style="padding:12px; border-radius:12px;">
                        <div style="font-size:12px; color:#64748b;">换老师保护</div>
                        <div style="font-size:22px; font-weight:800; color:${n.teacherChangeProtected?"#b45309":"#0f172a"};">${t(n.teacherChangeProtected?"已冻结":"正常")}</div>
                        <div style="font-size:12px; color:#64748b;">${t(n.teacherContinuityText||"任课连续")}</div>
                    </div>
                </div>
                <div style="border:1px solid #e2e8f0; border-radius:12px; padding:14px; background:#f8fafc;">
                    <div style="font-size:13px; font-weight:700; color:#334155; margin-bottom:10px;">培优 / 辅差名单</div>
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:10px;">
                        <div>
                            <button type="button" ${uiDeclaredAttrs("click","showTeacherFocusTargets",String(e||""),String(s||""),"excellentEdges")} style="font-size:12px; color:#0f766e; font-weight:800; margin-bottom:4px; border:0; background:transparent; cursor:pointer; padding:0;">培优边缘生</button>
                            <div style="font-size:12px; color:#475569; line-height:1.7;">${t(j(($=n.focusTargets)==null?void 0:$.excellentEdges,"暂无培优边缘生"))}</div>
                        </div>
                        <div>
                            <button type="button" ${uiDeclaredAttrs("click","showTeacherFocusTargets",String(e||""),String(s||""),"passEdges")} style="font-size:12px; color:#1d4ed8; font-weight:800; margin-bottom:4px; border:0; background:transparent; cursor:pointer; padding:0;">及格临界生</button>
                            <div style="font-size:12px; color:#475569; line-height:1.7;">${t(j((w=n.focusTargets)==null?void 0:w.passEdges,"暂无及格临界生"))}</div>
                        </div>
                        <div>
                            <button type="button" ${uiDeclaredAttrs("click","showTeacherFocusTargets",String(e||""),String(s||""),"lowRisk")} style="font-size:12px; color:#b45309; font-weight:800; margin-bottom:4px; border:0; background:transparent; cursor:pointer; padding:0;">辅差关注生</button>
                            <div style="font-size:12px; color:#475569; line-height:1.7;">${t(j((b=n.focusTargets)==null?void 0:b.lowRisk,"暂无辅差关注生"))}</div>
                        </div>
                    </div>
                    <div style="margin-top:10px; font-size:12px; color:#64748b;">${t(n.sampleDetailText||"")}</div>
                    <div style="margin-top:6px; font-size:12px; color:#64748b;">${t(((_=n.conversionMetrics)==null?void 0:_.detail)||"")}</div>
                    <div style="margin-top:6px; font-size:12px; color:#64748b;">${t(n.baselineExamId?`历史基线：${n.baselineExamId}`:"未加载历史基线，当前仅使用本次成绩的联考赋分与当前群体均值进行校正。")}</div>
                </div>
            `),l.style.display="flex"}function ne(){const e=L(),s=(e==null?void 0:e.role)||"guest",a=s==="teacher"||s==="class_teacher"?I():window.TEACHER_STATS||{};if(!Object.keys(a).length){window.UI.alert("请先进行教师分析");return}const n=new Set;Object.values(a).forEach(g=>Object.keys(g||{}).forEach(h=>n.add(h)));const l=window.XLSX.utils.book_new(),c=O(),u={};Object.keys(a).forEach(g=>{Object.keys(a[g]||{}).forEach(h=>{u[h]||(u[h]=[]),u[h].push({teacherName:g,data:a[g][h]})})}),Object.keys(u).sort(D).forEach(g=>{const h=u[g].sort((v,o)=>i(o.data.fairScore,0)-i(v.data.fairScore,0)),y=[["教师姓名","学科","任教班级","人数","均分",`联考赋分(${c.total})`,"联考赋分(折算100)","基线校正","基线覆盖","上次样本","共同样本","新增样本","缺考/退出","样本稳定度","任课连续性","转化分","转化调整","预计均分","优秀率","预计优秀率","及格率","预计及格率","低分率","预计低分率","工作量修正","置信系数","教学质量分","同科排名","培优边缘生","及格临界生","辅差关注生"]];h.forEach(({teacherName:v,data:o})=>{var T,E,N;y.push([v,g,o.classesText||o.classes||"",o.studentCount,window.getExcelNum(i(o.avgValue,0)),window.getExcelNum(i(o.leagueScoreRaw,0)),window.getExcelNum(i(o.leagueScore,0)),window.getExcelNum(i(o.baselineAdjustment,0)),o.baselineCoverageText||"0%",o.previousSampleCount||0,o.commonSampleCount||0,o.addedSampleCount||0,o.exitedSampleCount||0,o.sampleStabilityText||"0%",o.teacherContinuityText||"",window.getExcelNum(i(o.conversionScore,50)),window.getExcelNum(i(o.conversionAdjustment,0)),window.getExcelNum(i(o.expectedAvg,0)),window.getExcelPercent(i(o.excellentRate,0)),window.getExcelPercent(i(o.expectedExcellentRate,0)),window.getExcelPercent(i(o.passRate,0)),window.getExcelPercent(i(o.expectedPassRate,0)),window.getExcelPercent(i(o.lowRate,0)),window.getExcelPercent(i(o.expectedLowRate,0)),window.getExcelNum(i(o.workloadAdjustment,0)),window.getExcelNum(i(o.confidenceFactor,1)),window.getExcelNum(i(o.fairScore,0)),o.fairRank||"",j((T=o.focusTargets)==null?void 0:T.excellentEdges,""),j((E=o.focusTargets)==null?void 0:E.passEdges,""),j((N=o.focusTargets)==null?void 0:N.lowRisk,"")])});const r=typeof window.buildSafeSheetName=="function"?window.buildSafeSheetName(g,"教学质量"):String(g||"Sheet").slice(0,31);window.XLSX.utils.book_append_sheet(l,window.XLSX.utils.aoa_to_sheet(y),r)});const d=typeof window.buildTeacherExportTag=="function"?window.buildTeacherExportTag(e,n):new Date().toISOString().slice(0,10);window.XLSX.writeFile(l,`教师教学质量明细_${d}.xlsx`)}ee(),Object.assign(window,{renderTeacherTownshipRanking:J,teacherBuildCardList:G,teacherFormatFocusList:j,renderTeacherCards:X,renderTeacherCardsV2:X,calculatePerformanceLevel:V,calculatePerformanceLevelV2:V,renderTeacherComparisonTable:Q,renderTeacherComparisonTableV2:Q,renderTeacherFocusSummaryCell:Y,showTeacherFocusTargets:K,showTeacherFocusTargetsFromButton:le,openStudentSubjectDialogOrJump:ce,showTeacherDetails:te,showTeacherDetailsV2:te,exportTeacherComparisonExcel:ne,exportTeacherComparisonExcelV2:ne}),window.__TEACHER_ANALYSIS_UI_RUNTIME_PATCHED__=!0})();
