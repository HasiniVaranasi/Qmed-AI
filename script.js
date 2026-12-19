/* QMed AI — interactive standalone demonstration.
   No server, database, trained medical model or quantum simulator is connected. */
const $ = (selector, root=document) => root.querySelector(selector);
const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];

let datasets = [];
let activity = [];
let currentDataset = null;
let userProfile = {name:"Guest Researcher", email:""};
let chartInstances = {};
let toastTimer;

function notify(message){
  const toast=$("#toast");
  toast.textContent=message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>toast.classList.remove("show"),2800);
}

function icons(){
  if(window.lucide) lucide.createIcons();
}

function showPage(page){
  const target=$("#page-"+page);
  if(!target){page="home";}

  $$(".page").forEach(p=>p.classList.toggle("active",p.id==="page-"+page));
  $$(".nav-link").forEach(a=>a.classList.toggle("active",a.dataset.page===page));

  $("#mainNav").classList.remove("open");
  window.scrollTo({top:0,behavior:"smooth"});

  if(page==="dashboard"){
    updateDashboard();
    setTimeout(renderCharts,80);
  }

  icons();
}

function showPanel(panel){
  $$(".dash-panel").forEach(p=>p.classList.toggle("active",p.id==="panel-"+panel));
  $$(".side-link[data-panel]").forEach(a=>a.classList.toggle("active",a.dataset.panel===panel));

  const titles={
    overview:"Overview",
    upload:"Dataset upload",
    prediction:"Disease prediction",
    analytics:"Analytics",
    history:"Prediction history",
    settings:"Settings"
  };

  $("#dashTitle").textContent=titles[panel]||"Overview";
  $("#sidebar").classList.remove("open");

  if(panel==="analytics")setTimeout(renderCharts,80);
  if(panel==="history")renderHistory();

  icons();
}

document.addEventListener("click",e=>{
  const pageLink=e.target.closest("[data-page]");

  if(pageLink){
    e.preventDefault();
    showPage(pageLink.dataset.page);
    return;
  }

  const panelLink=e.target.closest("[data-panel]");

  if(panelLink){
    e.preventDefault();
    showPanel(panelLink.dataset.panel);
  }
});

$("#mobileMenu").addEventListener("click",()=>{
  $("#mainNav").classList.toggle("open");
});

$("#sideToggle").addEventListener("click",()=>{
  $("#sidebar").classList.toggle("open");
});

$("#logoutBtn").addEventListener("click",e=>{
  e.preventDefault();
  userProfile={name:"Guest Researcher",email:""};
  updateUserUI();
  showPage("home");
  notify("You have left the demo workspace.");
});

function updateUserUI(){
  const name=userProfile.name||"Guest Researcher";
  const initial=name.trim().charAt(0).toUpperCase()||"G";

  $("#sideUserName").textContent=name;
  $("#welcomeName").textContent=name.split(" ")[0];
  $("#userAvatar").textContent=initial;
  $("#topAvatar").textContent=initial;
  $("#settingsName").value=userProfile.name||"";
  $("#settingsEmail").value=userProfile.email||"";
}

$("#registerForm").addEventListener("submit",e=>{
  e.preventDefault();

  const name=$("#registerName").value.trim();
  const email=$("#registerEmail").value.trim();
  const password=$("#registerPassword").value;
  const confirm=$("#confirmPassword").value;

  if(password!==confirm){
    notify("Passwords do not match.");
    return;
  }

  if(password.length<4){
    notify("Please use at least 4 characters for this demo.");
    return;
  }

  userProfile={name,email};
  updateUserUI();
  showPage("dashboard");
  showPanel("overview");

  notify("Demo profile created in this browser session.");
});

$("#loginForm").addEventListener("submit",e=>{
  e.preventDefault();

  const email=$("#loginEmail").value.trim();
  const password=$("#loginPassword").value;

  if(!email||!password){
    notify("Please complete both fields.");
    return;
  }

  userProfile={
    name:email.split("@")[0]
      .replace(/[._-]/g," ")
      .replace(/\b\w/g,c=>c.toUpperCase()),
    email
  };

  updateUserUI();
  showPage("dashboard");
  showPanel("overview");

  notify("Demo login successful. No server authentication was used.");
});

$("#forgotLink").addEventListener("click",e=>{
  e.preventDefault();
  notify("Password reset requires a configured authentication backend.");
});

$("#saveSettings").addEventListener("click",()=>{
  const name=$("#settingsName").value.trim();
  const email=$("#settingsEmail").value.trim();

  if(!name||!email){
    notify("Please enter a name and email.");
    return;
  }

  userProfile={name,email};
  updateUserUI();
  notify("Profile updated for this session.");
});

function parseCSV(text){
  const rows=[];
  let row=[],cell="",quoted=false;

  for(let i=0;i<text.length;i++){
    const c=text[i],next=text[i+1];

    if(c==='"'&&quoted&&next==='"'){
      cell+='"';
      i++;
    }
    else if(c==='"'){
      quoted=!quoted;
    }
    else if(c===','&&!quoted){
      row.push(cell);
      cell="";
    }
    else if((c==='\n'||c==='\r')&&!quoted){
      if(c==='\r'&&next==='\n')i++;

      row.push(cell);

      if(row.some(v=>v.trim()!=="")){
        rows.push(row);
      }

      row=[];
      cell="";
    }
    else{
      cell+=c;
    }
  }

  row.push(cell);

  if(row.some(v=>v.trim()!=="")){
    rows.push(row);
  }

  return rows;
}

function inspectCSV(file){
  if(!file)return;

  if(!/\.csv$/i.test(file.name)){
    notify("Please select a CSV file. Excel support needs a parser/backend.");
    return;
  }

  if(file.size>5*1024*1024){
    notify("File exceeds the 5 MB demo limit.");
    return;
  }

  const reader=new FileReader();

  reader.onload=()=>{
    try{
      const parsed=parseCSV(String(reader.result||""));

      if(parsed.length<2){
        throw new Error("The file needs a header row and at least one data row.");
      }

      const headers=parsed[0].map((h,i)=>h.trim()||`Column ${i+1}`);

      const records=parsed.slice(1).map(r=>
        headers.map((_,i)=>(r[i]??"").trim())
      );

      currentDataset={
        name:file.name,
        size:file.size,
        headers,
        records,
        originalRecords:records.map(r=>[...r])
      };

      datasets.unshift({
        name:file.name,
        rows:records.length,
        columns:headers.length,
        at:new Date()
      });

      $("#dropZone").classList.add("hidden");
      $("#datasetDetails").classList.remove("hidden");
      $("#fileName").textContent=file.name;

      $("#fileMeta").textContent=
        `${records.length} rows · ${headers.length} columns · ${formatBytes(file.size)}`;

      renderDatasetPreview();
      updateDashboard();

      logActivity("Dataset inspected",`${file.name} · ${records.length} rows`);

      notify("CSV loaded locally and inspected.");
    }
    catch(err){
      notify(err.message||"Could not read this CSV file.");
    }
  };

  reader.onerror=()=>{
    notify("Unable to read the selected file.");
  };

  reader.readAsText(file);
}

function formatBytes(bytes){
  if(bytes<1024)return bytes+" B";
  if(bytes<1048576)return (bytes/1024).toFixed(1)+" KB";
  return (bytes/1048576).toFixed(2)+" MB";
}

$("#browseBtn").addEventListener("click",()=>{
  $("#datasetFile").click();
});

$("#datasetFile").addEventListener("change",e=>{
  inspectCSV(e.target.files[0]);
});

const drop=$("#dropZone");

["dragenter","dragover"].forEach(ev=>{
  drop.addEventListener(ev,e=>{
    e.preventDefault();
    drop.classList.add("dragover");
  });
});

["dragleave","drop"].forEach(ev=>{
  drop.addEventListener(ev,e=>{
    e.preventDefault();
    drop.classList.remove("dragover");
  });
});

drop.addEventListener("drop",e=>{
  inspectCSV(e.dataTransfer.files[0]);
});

function countMissing(records){
  return records.reduce(
    (sum,row)=>sum+row.filter(v=>v==="").length,
    0
  );
}

function countDuplicates(records){
  const seen=new Set();
  let n=0;

  records.forEach(r=>{
    const key=JSON.stringify(r);

    if(seen.has(key)){
      n++;
    }
    else{
      seen.add(key);
    }
  });

  return n;
}

function renderDatasetPreview(){
  if(!currentDataset)return;

  const {headers,records}=currentDataset;

  $("#rowTotal").textContent=records.length;
  $("#colTotal").textContent=headers.length;
  $("#missingTotal").textContent=countMissing(records);
  $("#duplicateTotal").textContent=countDuplicates(records);

  const table=$("#previewTable");
  table.innerHTML="";

  const thead=document.createElement("thead");
  const tr=document.createElement("tr");

  headers.forEach(h=>{
    const th=document.createElement("th");
    th.textContent=h;
    tr.appendChild(th);
  });

  thead.appendChild(tr);
  table.appendChild(thead);

  const tbody=document.createElement("tbody");

  records.slice(0,8).forEach(row=>{
    const tr=document.createElement("tr");

    headers.forEach((_,i)=>{
      const td=document.createElement("td");
      td.textContent=row[i]||"—";
      tr.appendChild(td);
    });

    tbody.appendChild(tr);
  });

  table.appendChild(tbody);

  const select=$("#targetColumn");
  select.innerHTML='<option value="">Select target column</option>';

  headers.forEach(h=>{
    const op=document.createElement("option");
    op.value=h;
    op.textContent=h;
    select.appendChild(op);
  });
}

$("#preprocessBtn").addEventListener("click",()=>{
  if(!currentDataset){
    notify("Upload a CSV dataset first.");
    return;
  }

  let rows=currentDataset.records.map(r=>[...r]);
  let messages=[];

  if($("#removeDuplicates").checked){
    const before=rows.length;
    const seen=new Set();

    rows=rows.filter(r=>{
      const k=JSON.stringify(r);

      if(seen.has(k))return false;

      seen.add(k);
      return true;
    });

    messages.push(`${before-rows.length} duplicate rows removed`);
  }

  if($("#fillMissing").checked){
    currentDataset.headers.forEach((h,col)=>{
      const nums=rows
        .map(r=>r[col])
        .filter(v=>v!==""&&Number.isFinite(Number(v)))
        .map(Number);

      if(nums.length){
        const mean=nums.reduce((a,b)=>a+b,0)/nums.length;

        rows.forEach(r=>{
          if(r[col]===""){
            r[col]=String(Number(mean.toFixed(4)));
          }
        });
      }
    });

    messages.push("numeric missing cells filled with column means");
  }

  if($("#normalizeData").checked){
    currentDataset.headers.forEach((h,col)=>{
      const vals=rows
        .map(r=>r[col])
        .filter(v=>v!==""&&Number.isFinite(Number(v)))
        .map(Number);

      if(vals.length>1){
        const min=Math.min(...vals);
        const max=Math.max(...vals);

        if(max!==min){
          rows.forEach(r=>{
            if(r[col]!==""&&Number.isFinite(Number(r[col]))){
              r[col]=String(
                Number(((Number(r[col])-min)/(max-min)).toFixed(4))
              );
            }
          });
        }
      }
    });

    messages.push("numeric columns min-max normalized");
  }

  currentDataset.records=rows;
  renderDatasetPreview();

  const target=$("#targetColumn").value;

  $("#preprocessMessage").textContent=
    (messages.length?messages.join("; "):"No preprocessing option selected.")+
    (target?` · Target: ${target}`:"");

  logActivity(
    "Preprocessing preview",
    messages.join(", ")||"No changes selected"
  );

  notify("Preprocessing preview updated.");
});

$("#removeDataset").addEventListener("click",()=>{
  currentDataset=null;

  $("#datasetDetails").classList.add("hidden");
  $("#dropZone").classList.remove("hidden");
  $("#datasetFile").value="";
  $("#preprocessMessage").textContent="";

  notify("Dataset removed from the page.");
});

$("#modelSelect").addEventListener("change",()=>{
  const hybrid=$("#modelSelect").value==="hybrid";

  $("#modelInfo").innerHTML=hybrid
    ?'<i data-lucide="atom"></i><span><b>Hybrid quantum-classical workflow · proposed</b><small>Quantum feature encoding and a variational circuit are not connected or executed in this prototype.</small></span>'
    :'<i data-lucide="brain-circuit"></i><span><b>Classical ML workflow</b><small>Would connect to a trained model through the Python API. No model is connected in this demo.</small></span>';

  icons();
});

$("#runDemoPrediction").addEventListener("click",()=>{
  const disease=$("#diseaseSelect").value;
  const model=$("#modelSelect").value;

  const modelName=model==="hybrid"
    ?"Hybrid quantum-classical · proposed, not executed"
    :"Classical ML · no trained model connected";

  const now=new Date();

  $("#predictionResult").innerHTML=`
    <div class="sample-result">
      <span class="sample-label">SYNTHETIC UI DEMONSTRATION · NOT A PREDICTION</span>
      <h3>Sample report layout</h3>
      <p>${escapeHTML(disease)} · ${now.toLocaleString()}</p>

      <div class="result-detail">
        <b>Predicted class:</b> Not generated<br>
        <b>Confidence / probability:</b> Not available<br>
        <b>Model selected:</b> ${escapeHTML(modelName)}
      </div>

      <div class="result-detail">
        <b>Why no prediction?</b><br>
        This demo has no trained model, patient input pipeline or Python inference API connected.
        No medical outcome has been calculated.
      </div>

      <button class="btn btn-outline btn-full" id="downloadReport">
        <i data-lucide="download"></i> Download demo status report
      </button>
    </div>
  `;

  $("#downloadReport").addEventListener("click",()=>{
    downloadText(
      "qmed-demo-report.txt",
      `QMed AI — DEMONSTRATION STATUS REPORT
Category selected: ${disease}
Model selected: ${modelName}
Date: ${now.toISOString()}
Result: No prediction generated. No trained model or inference API is connected.
This is not a medical diagnosis.`
    );
  });

  logActivity("Demo report viewed",`${disease} · ${modelName}`);
  updateDashboard();
  icons();

  notify("Demo report displayed. No prediction was run.");
});

function escapeHTML(s){
  return String(s).replace(/[&<>"']/g,c=>({
    "&":"&amp;",
    "<":"&lt;",
    ">":"&gt;",
    '"':"&quot;",
    "'":"&#39;"
  }[c]));
}

function downloadText(filename,text){
  const blob=new Blob([text],{type:"text/plain"});
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");

  a.href=url;
  a.download=filename;
  a.click();

  URL.revokeObjectURL(url);
}

function logActivity(action,details){
  activity.unshift({
    action,
    details,
    date:new Date()
  });

  renderHistory();
  updateDashboard();
}

function renderHistory(){
  const list=$("#historyList");
  list.innerHTML="";

  if(!activity.length){
    list.className="empty-state";

    list.innerHTML=`
      <i data-lucide="history"></i>
      <b>No history available</b>
      <span>Run a sample demonstration to create an activity entry.</span>
    `;

    icons();
    return;
  }

  list.className="activity-list";

  activity.forEach(item=>{
    const row=document.createElement("div");
    row.className="activity-row";

    row.innerHTML=`
      <span class="workflow-icon">
        <i data-lucide="check-circle-2"></i>
      </span>

      <span>
        <b>${escapeHTML(item.action)}</b>
        <small>${escapeHTML(item.details)}</small>
      </span>

      <time>${item.date.toLocaleString()}</time>
    `;

    list.appendChild(row);
  });

  icons();
}

$("#clearHistory").addEventListener("click",()=>{
  activity=[];
  renderHistory();
  updateDashboard();
  notify("Local activity history cleared.");
});

function updateDashboard(){
  $("#datasetCount").textContent=datasets.length;

  $("#predictionCount").textContent=
    activity.filter(x=>x.action==="Demo report viewed").length;

  const recent=$("#recentActivity");
  recent.innerHTML="";

  if(!activity.length){
    recent.className="empty-state";

    recent.innerHTML=`
      <i data-lucide="clipboard-list"></i>
      <b>No activity yet</b>
      <span>Upload a dataset or explore the demo prediction page.</span>
    `;
  }
  else{
    recent.className="activity-list";

    activity.slice(0,4).forEach(item=>{
      const row=document.createElement("div");
      row.className="activity-row";

      row.innerHTML=`
        <span class="workflow-icon">
          <i data-lucide="activity"></i>
        </span>

        <span>
          <b>${escapeHTML(item.action)}</b>
          <small>${escapeHTML(item.details)}</small>
        </span>

        <time>${item.date.toLocaleTimeString()}</time>
      `;

      recent.appendChild(row);
    });
  }

  icons();
}

function destroyChart(id){
  if(chartInstances[id]){
    chartInstances[id].destroy();
    delete chartInstances[id];
  }
}

function renderCharts(){
  if(!window.Chart)return;

  const activityCanvas=$("#activityChart");

  if(activityCanvas&&activityCanvas.offsetParent!==null){
    destroyChart("activity");

    chartInstances.activity=new Chart(activityCanvas,{
      type:"line",

      data:{
        labels:["Mon","Tue","Wed","Thu","Fri","Sat","Sun"],

        datasets:[{
          label:"Illustrative sample",
          data:[3,5,4,8,6,10,7],
          borderColor:"#16A34A",
          backgroundColor:"rgba(22,163,74,.10)",
          fill:true,
          tension:.4,
          pointRadius:3,
          pointBackgroundColor:"#16A34A"
        }]
      },

      options:{
        responsive:true,
        maintainAspectRatio:false,

        plugins:{
          legend:{display:false}
        },

        scales:{
          x:{
            grid:{display:false},
            ticks:{
              color:"#8b9b97",
              font:{size:9}
            }
          },

          y:{
            beginAtZero:true,
            grid:{color:"#edf2ef"},
            ticks:{
              color:"#8b9b97",
              font:{size:9},
              precision:0
            }
          }
        }
      }
    });
  }

  const diseaseCanvas=$("#diseaseChart");

  if(diseaseCanvas&&diseaseCanvas.offsetParent!==null){
    destroyChart("disease");

    chartInstances.disease=new Chart(diseaseCanvas,{
      type:"doughnut",

      data:{
        labels:["Diabetes","Heart disease","Breast cancer"],

        datasets:[{
          data:[40,35,25],
          backgroundColor:["#16A34A","#38BDF8","#A7F3D0"],
          borderWidth:0,
          hoverOffset:5
        }]
      },

      options:{
        responsive:true,
        maintainAspectRatio:false,
        cutout:"70%",

        plugins:{
          legend:{
            position:"bottom",
            labels:{
              boxWidth:8,
              padding:15,
              font:{size:9},
              color:"#637772"
            }
          }
        }
      }
    });
  }
}

$("#analyticsDisease").addEventListener("change",()=>{
  notify("Filter selected. No evaluated model data is connected.");
});

$("#analyticsModel").addEventListener("change",()=>{
  notify("Filter selected. No evaluated model data is connected.");
});

$("#contactForm").addEventListener("submit",e=>{
  e.preventDefault();

  const name=$("#contactName").value.trim();
  const email=$("#contactEmail").value.trim();
  const subject=$("#contactSubject").value.trim();
  const message=$("#contactMessage").value.trim();

  if(!name||!email||!subject||!message){
    notify("Please complete all contact fields.");
    return;
  }

  e.target.reset();
  notify("Demo message validated. Connect a backend to submit it.");
});

window.addEventListener("resize",()=>{
  if($("#page-dashboard").classList.contains("active")){
    renderCharts();
  }
});

updateUserUI();
updateDashboard();
icons();