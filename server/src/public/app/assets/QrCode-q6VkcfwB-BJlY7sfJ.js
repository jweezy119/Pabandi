import{j as l,t as m}from"./react-Box1sH94.js";import{b as d}from"./browser-CYAfahY6.js";import{g as p}from"./PrivyProvider-BU0c5Pb7.js";import{d5 as u,da as f,db as C}from"./useWallets-CWNYAw7o-DLFEMFiH.js";const $=e=>l.jsx("svg",{viewBox:"0 0 50 50",fill:"none",xmlns:"http://www.w3.org/2000/svg",...e,children:l.jsx("rect",{width:"50",height:"50",fill:"black",rx:10,ry:10})});let c=(e,r,t,o,g)=>{for(let i=r;i<r+o;i++)for(let s=t;s<t+g;s++){let a=e==null?void 0:e[s];a&&a[i]&&(a[i]=0)}return e},z=(e,r)=>{let t=d.create(e,{errorCorrectionLevel:r}).modules,o=f(Array.from(t.data),t.size);return o=c(o,0,0,7,7),o=c(o,o.length-7,0,7,7),c(o,0,o.length-7,7,7)},b=({x:e,y:r,cellSize:t,bgColor:o,fgColor:g})=>l.jsx(l.Fragment,{children:[0,1,2].map(i=>l.jsx("circle",{r:t*(7-2*i)/2,cx:e+7*t/2,cy:r+7*t/2,fill:i%2!=0?o:g},`finder-${e}-${r}-${i}`))}),j=({cellSize:e,matrixSize:r,bgColor:t,fgColor:o})=>l.jsx(l.Fragment,{children:[[0,0],[(r-7)*e,0],[0,(r-7)*e]].map(([g,i])=>l.jsx(b,{x:g,y:i,cellSize:e,bgColor:t,fgColor:o},`finder-${g}-${i}`))}),S=({matrix:e,cellSize:r,color:t})=>l.jsx(l.Fragment,{children:e.map((o,g)=>o.map((i,s)=>i?l.jsx("rect",{height:r-.4,width:r-.4,x:g*r+.1*r,y:s*r+.1*r,rx:.5*r,ry:.5*r,fill:t},`cell-${g}-${s}`):l.jsx(m.Fragment,{},`circle-${g}-${s}`)))}),w=({cellSize:e,matrixSize:r,element:t,sizePercentage:o,bgColor:g})=>{if(!t)return l.jsx(l.Fragment,{});let i=r*(o||.14),s=Math.floor(r/2-i/2),a=Math.floor(r/2+i/2);(a-s)%2!=r%2&&(a+=1);let n=(a-s)*e,x=n-.2*n,h=s*e;return l.jsxs(l.Fragment,{children:[l.jsx("rect",{x:s*e,y:s*e,width:n,height:n,fill:g}),l.jsx(t,{x:h+.1*n,y:h+.1*n,height:x,width:x})]})},v=e=>{var i;let r=e.outputSize,t=z(e.url,e.errorCorrectionLevel),o=r/t.length,g=C(2*o,{min:.025*r,max:.036*r});return l.jsxs("svg",{height:e.outputSize,width:e.outputSize,viewBox:`0 0 ${e.outputSize} ${e.outputSize}`,style:{height:"100%",width:"100%",padding:`${g}px`},children:[l.jsx(S,{matrix:t,cellSize:o,color:e.fgColor}),l.jsx(j,{cellSize:o,matrixSize:t.length,fgColor:e.fgColor,bgColor:e.bgColor}),l.jsx(w,{cellSize:o,element:(i=e.logo)==null?void 0:i.element,bgColor:e.bgColor,matrixSize:t.length})]})},y=p.div.attrs({className:"ph-no-capture"})`
  display: flex;
  justify-content: center;
  align-items: center;
  height: ${e=>`${e.$size}px`};
  width: ${e=>`${e.$size}px`};
  margin: auto;
  background-color: ${e=>e.$bgColor};

  && {
    border-width: 2px;
    border-color: ${e=>e.$borderColor};
    border-radius: var(--privy-border-radius-md);
  }
`;const B=e=>{let{appearance:r}=u(),t=e.bgColor||"#FFFFFF",o=e.fgColor||"#000000",g=e.size||160,i=r.palette.colorScheme==="dark"?t:o;return l.jsx(y,{$size:g,$bgColor:t,$fgColor:o,$borderColor:i,children:l.jsx(v,{url:e.url,logo:e.hideLogo?void 0:{element:e.squareLogoElement??$},outputSize:g,bgColor:t,fgColor:o,errorCorrectionLevel:e.errorCorrectionLevel||"Q"})})};export{B as x};
