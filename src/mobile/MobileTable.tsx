import {Children,cloneElement,isValidElement,type ReactNode,type ReactElement,type TableHTMLAttributes} from 'react';
function text(node:ReactNode):string{return Children.toArray(node).map(n=>isValidElement<{children?:ReactNode}>(n)?text(n.props.children):typeof n==='string'||typeof n==='number'?String(n):'').join(' ');}
export default function MobileTable({children,...props}:TableHTMLAttributes<HTMLTableElement>){
 const sections=Children.toArray(children);
 const head=sections.find(n=>isValidElement(n)&&n.type==='thead') as ReactElement<{children:ReactNode}>|undefined;
 const headings:string[]=[];
 if(head)Children.forEach(head.props.children,row=>{if(isValidElement<{children:ReactNode}>(row))Children.toArray(row.props.children).forEach(cell=>headings.push(text(cell)||'Ações'));});
 const content=sections.map(section=>{
  if(!isValidElement<{children:ReactNode}>(section)||!['tbody','tfoot'].includes(String(section.type)))return section;
  return cloneElement(section,{},Children.map(section.props.children,row=>{
   if(!isValidElement<{children:ReactNode}>(row))return row;
   return cloneElement(row,{},Children.toArray(row.props.children).map((cell,i)=>{
    if(!isValidElement<{children:ReactNode;colSpan?:number;'data-label'?:string}>(cell))return cell;
    return cloneElement(cell,{'data-label':cell.props.colSpan?'':head?headings[i]||'Valor':undefined});
   }));
  }));
 });
 return <table {...props} className={`mobile-table ${props.className||''}`}>{content}</table>;
}
