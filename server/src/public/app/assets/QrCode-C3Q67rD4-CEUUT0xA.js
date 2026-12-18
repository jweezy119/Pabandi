import{j as l,t as m}from"./react-CYcAy0-I.js";import{l as d}from"./browser-B3I1E8zN.js";import{b as p}from"./PrivyProvider-ClsDM6ha.js";import{d5 as u,db as f,dc as C}from"./useWallets-CZJaF_gn-RAJjK8iM.js";const $=e=>l.jsx("svg",{viewBox:"0 0 50 50",fill:"none",xmlns:"http://www.w3.org/2000/svg",...e,children:l.jsx("rect",{width:"50",height:"50",fill:"black",rx:10,ry:10})});let c=(e,r,t,o,g)=>{for(let i=r;i<r+o;i++)for(let n=t;n<t+g;n++){let s=e==null?void 0:e[n];s&&s[i]&&(s[i]=0)}return e},z=(e,r)=>{let t=d.create(e,{errorCorrectionLevel:r}).modules,o=f(Array.from(t.data),t.size);return o=c(o,0,0,7,7),o=c(o,o.length-7,0,7,7),c(o,0,o.length-7,7,7)},b=({x:e,y:r,cellSize:t,bgColor:o,fgColor:g})=>l.jsx(l.Fragment,{children:[0,1,2].map((i=>l.jsx("circle",{r:t*(7-2*i)/2,cx:e+7*t/2,cy:r+7*t/2,fill:i%2!=0?o:g},`finder-${e}-${r}-${i}`)))}),j=({cellSize:e,matrixSize:r,bgColor:t,fgColor:o})=>l.jsx(l.Fragment,{children:[[0,0],[(r-7)*e,0],[0,(r-7)*e]].map((([g,i])=>l.jsx(b,{x:g,y:i,cellSize:e,bgColor:t,fgColor:o},`finder-${g}-${i}`)))}),S=({matrix:e,cellSize:r,color:t})=>l.jsx(l.Fragment,{children:e.map(((o,g)=>o.map(((i,n)=>i?l.jsx("rect",{height:r-.4,width:r-.4,x:g*r+.1*r,y:n*r+.1*r,rx:.5*r,ry:.5*r,fill:t},`cell-${g}-${n}`):l.jsx(m.Fragment,{},`circle-${g}-${n}`)))))}),w=({cellSize:e,matrixSize:r,element:t,sizePercentage:o,bgColor:g})=>{if(!t)return l.jsx(l.Fragment,{});let i=r*(o||.14),n=Math.floor(r/2-i/2),s=Math.floor(r/2+i/2);(s-n)%2!=r%2&&(s+=1);let a=(s-n)*e,x=a-.2*a,h=n*e;return l.jsxs(l.Fragment,{children:[l.jsx("rect",{x:n*e,y:n*e,width:a,height:a,fill:g}),l.jsx(t,{x:h+.1*a,y:h+.1*a,height:x,width:x})]})},v=e=>{var i;let r=e.outputSize,t=z(e.url,e.errorCorrectionLevel),o=r/t.length,g=C(2*o,{min:.025*r,max:.036*r});return l.jsxs("svg",{height:e.outputSize,width:e.outputSize,viewBox:`0 0 ${e.outputSize} ${e.outputSize}`,style:{height:"100%",width:"100%",padding:`${g}px`},children:[l.jsx(S,{matrix:t,cellSize:o,color:e.fgColor}),l.jsx(j,{cellSize:o,matrixSize:t.length,fgColor:e.fgColor,bgColor:e.bgColor}),l.jsx(w,{cellSize:o,element:(i=e.logo)==null?void 0:i.element,bgColor:e.bgColor,matrixSize:t.length})]})},y=p.div.attrs({className:"ph-no-capture"})`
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
`;const E=e=>{let{appearance:r}=u(),t=e.bgColor||"#FFFFFF",o=e.fgColor||"#000000",g=e.size||160,i=r.palette.colorScheme==="dark"?t:o;return l.jsx(y,{$size:g,$bgColor:t,$fgColor:o,$borderColor:i,children:l.jsx(v,{url:e.url,logo:e.hideLogo?void 0:{element:e.squareLogoElement??$},outputSize:g,bgColor:t,fgColor:o,errorCorrectionLevel:e.errorCorrectionLevel||"Q"})})};export{E as $};
