import{c as r,_ as a}from"./PrivyProvider-ClsDM6ha.js";const i=a`
  from, to {
    background: var(--privy-color-foreground-4);
    color: var(--privy-color-foreground-4);
  }

  50% {
    background: var(--privy-color-foreground-accent);
    color: var(--privy-color-foreground-accent);
  }
`,c=r`
  ${o=>o.$isLoading?r`
          width: 35%;
          animation: ${i} 2s linear infinite;
          border-radius: var(--privy-border-radius-sm);
        `:""}
`;export{i as a,c as i};
