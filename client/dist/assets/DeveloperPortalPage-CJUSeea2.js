import{r as i,j as e}from"./react-CYcAy0-I.js";import{G as h}from"./GlassNavHeader-DvUmITSe.js";import{A as m}from"./index-DLz4e_e5.js";import{L as x}from"./router-Ba7Up_Kh.js";import{L as y}from"./layers-BrPsL3b-.js";import{C as f}from"./cpu-KKycNLmB.js";import{S as v}from"./shield-check-CY3iLWRA.js";import{P as b}from"./play-DvKNwXcZ.js";import{T as j}from"./terminal-CSy52uYi.js";import{C as N}from"./check-C1q8ae9u.js";import{C as w}from"./copy-mr9BPI5_.js";import"./menu-CfYN04T9.js";import"./arrow-right-DK5YLPtf.js";import"./motion-iHNp0vKW.js";import"./http-dRDNrHTx.js";const S=`// 1. Your agent opens a tab — the Trust Score sets the ceiling, server-side.
const session = await fetch('https://api.pabandi.com/api/v1/engine/session/open', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    ownerType: 'agent',
    ownerId: 'your-agent-id',
    trustScore: 780,          // Optional floor — can only lower the tier
    currency: 'USDC'
  })
}).then(r => r.json());
// → 201 { success: true, data: { sessionId, totalLimit: 500, remaining, ... } }

// 2. Settle against the tab — deposits are the engine's decision.
const action = await fetch('https://api.pabandi.com/api/v1/engine/action', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    sessionId: session.data.sessionId,
    actionType: 'booking',
    amount: 1000,
    payload: { businessId, serviceId, date, time },
  })
}).then(r => r.json());

// 3. Settle once on Solana when the tab is done.
await fetch('https://api.pabandi.com/api/v1/engine/session/close', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ sessionId: session.data.sessionId, settle: true })
});`,P=`// Forward-predict task fulfillment & Human-in-the-Loop policy
const risk = await fetch('https://api.pabandi.com/api/v1/predictive/task-risk', {
  method: 'POST',
  headers: {
    'Authorization': 'Bearer ' + process.env.PABANDI_API_KEY,
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    scopeComplexity: 'high',
    budgetUsd: 850,
    leadTimeHours: 12,
    requiresVcapProof: true
  })
}).then(r => r.json());
// → { completionProbability: 0.91, riskTier: 'LOW', hitlPolicy: 'ASSISTED', factors: [...] }`,k=`app.post('/live-sale/checkout', async (req, res) => {
  const { amount, seller_id, currency } = req.body;

  const result = await fetch(
    'https://api.pabandi.com/api/v1/checkout/embed-checkout',
    {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + process.env.PABANDI_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        businessId: seller_id,
        amount,
        currency: currency || 'USD',
        successUrl: 'https://your-site.com/order/success',
        cancelUrl: 'https://your-site.com/order/cancel',
        source: 'LIVE_SELLER'
      })
    }
  );

  const data = await result.json();
  if (data.success && data.data?.checkoutUrl) {
    return res.json({ checkout_allowed: true, checkoutUrl: data.data.checkoutUrl });
  }
  return res.json({ checkout_allowed: false, reason: data.error || 'Checkout failed' });
});`,I=`// Quickstart: Resolve a trust score by email or wallet
const response = await fetch('https://api.pabandi.com/api/v1/trust/resolve/user@example.com', {
  headers: { 'Authorization': 'Bearer YOUR_API_KEY' }
});
const { data } = await response.json();
console.log(data.scores.payment, data.scores.showUp);`,T=`pip install pabandi-sdk

from pabandi import TrustClient

client = TrustClient(api_key="YOUR_KEY")

# Resolve trust score
score = client.trust.resolve("user@example.com")
print(score.payment, score.show_up)

# Create milestone escrow
escrow = client.escrow.create(
    reference_id="order-123",
    template="freelance",
    parties=[{"partyId": "buyer-1", "role": "buyer"}],
    amount=500,
    currency="USDC",
    conditions=[{"type": "milestone", "verify": {"milestoneId": "m1"}}],
    deadline="2026-12-31"
)`;function a({title:o,code:l}){const[r,n]=i.useState(!1),c=async()=>{try{await navigator.clipboard.writeText(l),n(!0),setTimeout(()=>n(!1),1600)}catch{}};return e.jsxs("div",{className:"pg-glass overflow-hidden",children:[e.jsxs("div",{className:"flex items-center justify-between px-4 py-2.5 border-b",style:{borderColor:"var(--pg-line)",background:"rgba(0,0,0,0.25)"},children:[e.jsxs("span",{className:"text-xs font-mono flex items-center gap-2",style:{color:"var(--pg-muted)"},children:[e.jsx(j,{className:"w-3.5 h-3.5",style:{color:"var(--pg-clay)"}}),o]}),e.jsxs("button",{onClick:c,className:"inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono",style:{background:"var(--pg-glass-2)",border:"1px solid var(--pg-line)",color:"var(--pg-muted)"},children:[r?e.jsx(N,{className:"w-3.5 h-3.5 text-emerald-400"}):e.jsx(w,{className:"w-3.5 h-3.5"}),r?"copied":"copy"]})]}),e.jsx("pre",{className:"p-5 overflow-x-auto text-xs sm:text-sm leading-relaxed m-0",style:{fontFamily:"var(--pg-mono)",color:"#d7dbe6"},children:e.jsx("code",{children:l})})]})}function q(){const[o,l]=i.useState("apex-design"),[r,n]=i.useState(""),[c,p]=i.useState(!1),[t,u]=i.useState("engine"),g=async()=>{if(o.trim()){p(!0);try{const d=await(await fetch(`${m}/api/v1/trust/resolve/${encodeURIComponent(o.trim())}`)).json();n(JSON.stringify(d,null,2))}catch(s){n(`Error: ${s.message}`)}finally{p(!1)}}};return e.jsxs("div",{className:"pg-root",children:[e.jsx("div",{className:"pg-grid-bg","aria-hidden":"true"}),e.jsx("div",{className:"pg-aurora a1","aria-hidden":"true"}),e.jsx("div",{className:"pg-aurora a2","aria-hidden":"true"}),e.jsx(h,{}),e.jsxs("main",{className:"pg-container",style:{paddingTop:52,paddingBottom:96},children:[e.jsxs("section",{className:"text-center max-w-3xl mx-auto mb-12",children:[e.jsx("span",{className:"pg-eyebrow",children:"PABANDI API · MCP · OPENAPI 3.0"}),e.jsxs("h1",{style:{fontFamily:"var(--pg-display)",fontSize:"clamp(34px, 4.8vw, 56px)",lineHeight:1.05,letterSpacing:"-0.03em",fontWeight:700,margin:"14px 0 16px"},children:["The settlement layer for ",e.jsx("span",{className:"pg-grad",children:"the agent economy."})]}),e.jsx("p",{style:{color:"var(--pg-muted)",fontSize:17,lineHeight:1.6,margin:"0 auto 26px",maxWidth:620},children:"Open a session with $100, execute 50 API or MCP calls, predict risk before funds move, and settle once on Solana or fiat rails."}),e.jsxs("div",{className:"flex flex-wrap items-center justify-center gap-3",children:[e.jsx("a",{href:"mailto:jay@pabandi.com",className:"pg-btn pg-btn-primary",children:"Request API Key →"}),e.jsx("a",{href:`${m}/.well-known/openapi.json`,target:"_blank",rel:"noopener noreferrer",className:"pg-btn pg-btn-ghost",children:"OpenAPI Spec"}),e.jsx(x,{to:"/agents",className:"pg-btn pg-btn-ghost",children:"MCP & Agent SDK"})]})]}),e.jsx("div",{className:"flex flex-wrap gap-2 justify-center mb-10",role:"tablist",children:[["engine","Session Engine"],["predictive","Predictive ML"],["quickstart","Quickstart"],["sdks","SDKs"],["playground","Live Playground"]].map(([s,d])=>e.jsx("button",{role:"tab","aria-selected":t===s,onClick:()=>u(s),className:`pg-tab ${t===s?"active":""}`,children:d},s))}),t==="engine"&&e.jsxs("div",{className:"max-w-4xl mx-auto space-y-6",children:[e.jsx("div",{className:"grid grid-cols-1 md:grid-cols-3 gap-4",children:[{n:"01",icon:e.jsx(y,{className:"w-4 h-4",style:{color:"var(--pg-clay)"}}),title:"Open a tab",body:"One call. The Trust Score sets the ceiling server-side — an agent can declare itself unproven, never proven."},{n:"02",icon:e.jsx(f,{className:"w-4 h-4",style:{color:"var(--pg-indigo)"}}),title:"Spend against it",body:"Bookings, invoice payments, escrow. The engine decides deposits; nobody signs per payment."},{n:"03",icon:e.jsx(v,{className:"w-4 h-4",style:{color:"var(--pg-green)"}}),title:"Settle once",body:"Fifty calls, one Solana settlement. Receipts hash what was authorised against what shipped."}].map(s=>e.jsxs("div",{className:"pg-glass p-5 space-y-2",children:[e.jsxs("div",{className:"flex items-center justify-between",children:[s.icon,e.jsx("span",{className:"text-xs font-mono",style:{color:"var(--pg-dim)"},children:s.n})]}),e.jsx("h3",{style:{fontFamily:"var(--pg-display)",fontSize:17,fontWeight:700,margin:0},children:s.title}),e.jsx("p",{style:{color:"var(--pg-muted)",fontSize:13.5,lineHeight:1.55,margin:0},children:s.body})]},s.n))}),e.jsx(a,{title:"session_lifecycle.js",code:S})]}),t==="predictive"&&e.jsxs("div",{className:"max-w-4xl mx-auto space-y-6",children:[e.jsxs("div",{className:"pg-glass p-6 space-y-2",children:[e.jsx("span",{className:"pg-badge new",children:"BAYESIAN ENGINE V2"}),e.jsx("h2",{style:{fontFamily:"var(--pg-display)",fontSize:22,fontWeight:700,margin:"8px 0 4px"},children:"Forward-predict completion & dispute risk"}),e.jsxs("p",{style:{color:"var(--pg-muted)",fontSize:14.5,lineHeight:1.6,margin:0},children:["Call ",e.jsx("code",{className:"font-mono text-xs px-1.5 py-0.5 rounded",style:{background:"rgba(255,255,255,0.08)"},children:"POST /api/v1/predictive/task-risk"}),","," ",e.jsx("code",{className:"font-mono text-xs px-1.5 py-0.5 rounded",style:{background:"rgba(255,255,255,0.08)"},children:"/deal-risk"}),", or"," ",e.jsx("code",{className:"font-mono text-xs px-1.5 py-0.5 rounded",style:{background:"rgba(255,255,255,0.08)"},children:"/simulate"})," to receive calibrated probabilities, recommended collateral ratios, and explainable factor attribution."]})]}),e.jsx(a,{title:"predictive_risk.js",code:P})]}),t==="quickstart"&&e.jsxs("div",{className:"max-w-4xl mx-auto space-y-5",children:[e.jsx(a,{title:"1. Export your API key",code:'export PABANDI_API_KEY="pab_live_..."'}),e.jsx(a,{title:"2. Resolve a trust score",code:I}),e.jsx(a,{title:"3. Live-Sale embed checkout (Node/Express)",code:k})]}),t==="sdks"&&e.jsxs("div",{className:"max-w-4xl mx-auto space-y-5",children:[e.jsx(a,{title:"JavaScript / TypeScript",code:`npm install @pabandi/trust

import { TrustClient } from '@pabandi/trust';

const client = new TrustClient({ apiKey: process.env.PABANDI_API_KEY });
const score = await client.trust.resolve('user@example.com');`}),e.jsx(a,{title:"Python",code:T})]}),t==="playground"&&e.jsx("div",{className:"max-w-3xl mx-auto",children:e.jsxs("div",{className:"pg-glass p-6 space-y-4",children:[e.jsxs("div",{children:[e.jsx("h2",{style:{fontFamily:"var(--pg-display)",fontSize:20,fontWeight:700,margin:"0 0 4px"},children:"Live Trust API Playground"}),e.jsx("p",{style:{color:"var(--pg-muted)",fontSize:14,margin:0},children:"Test the public trust resolver right here — no API key required."})]}),e.jsxs("div",{className:"flex flex-col sm:flex-row gap-3",children:[e.jsx("input",{type:"text",value:o,onChange:s=>l(s.target.value),placeholder:"Enter handle, email, or wallet address...",className:"pg-input font-mono text-sm flex-1"}),e.jsxs("button",{onClick:g,disabled:c,className:"pg-btn pg-btn-primary",children:[e.jsx(b,{className:"w-4 h-4"}),c?"Running…":"Run Request"]})]}),r&&e.jsx("pre",{className:"p-4 rounded-xl overflow-x-auto text-xs m-0",style:{background:"rgba(0,0,0,0.45)",border:"1px solid var(--pg-line)",fontFamily:"var(--pg-mono)",color:"var(--pg-green)"},children:r})]})})]})]})}export{q as default};
