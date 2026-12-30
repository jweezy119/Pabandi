import{r as i,j as n}from"./react-CYcAy0-I.js";import{N as V,b as v}from"./PrivyProvider-BqQEYuki.js";import{d3 as z,dI as l,dJ as E,dK as L,dL as T,dM as U,dN as p}from"./useWallets-CZJaF_gn-B4pTQAhI.js";import{a as q,n as R}from"./ModalHeader-Cpr12QDv-BpjGki4p.js";import{r as I}from"./PhoneCountryDropdown-ByTf_otu-BvYiNMMI.js";import{n as B}from"./Chip-CZKIKt9K-BoTKUk3X.js";const Z=i.forwardRef(((e,w)=>{let c=z(),[y,C]=i.useState(!1),{accountType:k}=V(),[a,s]=i.useState(""),[r,$]=i.useState(e.defaultCountry??(c==null?void 0:c.intl.defaultCountry)??"US"),j=l(a,r),h=E(r),S=L(r),N=T(r),g=!j,[x,b]=i.useState(!1),P=N.length,f=o=>{let t=o.target.value;$(t),s(""),e.onChange&&e.onChange({rawPhoneNumber:a,qualifiedPhoneNumber:p(a,t),countryCode:t,isValid:l(a,r)})},m=(o,t)=>{try{let d=o.replace(/\D/g,"")===a.replace(/\D/g,"")?o:h.input(o);s(d),e.onChange&&e.onChange({rawPhoneNumber:d,qualifiedPhoneNumber:p(o,t),countryCode:t,isValid:l(o,t)})}catch(d){console.error("Error processing phone number:",d)}},u=()=>{b(!0);let o=p(a,r);e.onSubmit({rawPhoneNumber:a,qualifiedPhoneNumber:o,countryCode:r,isValid:l(a,r)}).finally((()=>b(!1)))};return i.useEffect((()=>{if(e.defaultValue){let o=U(e.defaultValue);h.reset(),f({target:{value:o.countryCode}}),m(o.phone,o.countryCode)}}),[e.defaultValue]),n.jsxs(n.Fragment,{children:[n.jsx(D,{children:n.jsxs(F,{$callingCodeLength:P,$stacked:e.stacked,children:[n.jsx(I,{value:r,onChange:f}),n.jsx("input",{ref:w,id:"phone-number-input",className:"login-method-button",type:"tel",placeholder:S,onFocus:()=>C(!0),onChange:o=>{m(o.target.value,r)},onKeyUp:o=>{o.key==="Enter"&&u()},value:a,autoComplete:"tel"}),k!=="phone"||y||e.hideRecent?e.stacked||e.noIncludeSubmitButton?n.jsx("span",{}):n.jsx(q,{isSubmitting:x,onClick:u,disabled:g,children:"Submit"}):n.jsx(B,{color:"gray",children:"Recent"})]})}),e.stacked&&!e.noIncludeSubmitButton?n.jsx(R,{loading:x,loadingText:null,onClick:u,disabled:g,children:"Submit"}):null]})}));let D=v.div`
  width: 100%;
`,F=v.label`
  --country-code-dropdown-width: calc(54px + calc(12 * ${e=>e.$callingCodeLength}px));
  --phone-input-extra-padding-left: calc(12px + calc(3 * ${e=>e.$callingCodeLength}px));
  display: block;
  position: relative;
  width: 100%;

  /* Tablet and Up */
  @media (min-width: 441px) {
    --country-code-dropdown-width: calc(52px + calc(10 * ${e=>e.$callingCodeLength}px));
  }

  && > select {
    font-size: 16px;
    height: 24px;
    position: absolute;
    margin: 13px calc(var(--country-code-dropdown-width) / 4);
    line-height: 24px;
    width: var(--country-code-dropdown-width);
    background-color: var(--privy-color-background);
    background-size: auto;
    background-position-x: right;
    cursor: pointer;

    /* Tablet and Up */
    @media (min-width: 441px) {
      font-size: 14px;
      width: var(--country-code-dropdown-width);
    }

    :focus {
      outline: none;
      box-shadow: none;
    }
  }

  && > input {
    font-size: 16px;
    line-height: 24px;
    color: var(--privy-color-foreground);

    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;

    padding: 12px 88px 12px
      calc(var(--country-code-dropdown-width) + var(--phone-input-extra-padding-left));
    padding-right: ${e=>e.$stacked?"16px":"88px"};
    flex-grow: 1;
    background: var(--privy-color-background);
    border: 1px solid var(--privy-color-foreground-4);
    border-radius: var(--privy-border-radius-md);
    width: 100%;

    :focus {
      outline: none;
      border-color: var(--privy-color-accent);
    }

    :autofill,
    :-webkit-autofill {
      background: var(--privy-color-background);
    }

    /* Tablet and Up */
    @media (min-width: 441px) {
      font-size: 14px;
      padding-right: 78px;
    }
  }

  && > :last-child {
    right: 16px;
    position: absolute;
    top: 50%;
    transform: translate(0, -50%);
  }

  && > button:last-child {
    right: 0;
    line-height: 24px;
    padding: 13px 17px;

    :focus {
      outline: none;
      border-color: var(--privy-color-accent);
    }
  }

  && > input::placeholder {
    color: var(--privy-color-foreground-3);
  }
`;export{Z as v};
