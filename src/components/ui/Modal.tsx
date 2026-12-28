import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from './button'

export function Modal({title,description,children,onClose,busy=false}:{title:string;description?:string;children:ReactNode;onClose:()=>void;busy?:boolean}) {
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const dialog=ref.current!;dialog.showModal();return()=>dialog.close()},[])
 return <dialog ref={ref} className="dialog" aria-labelledby="dialog-title" aria-describedby={description?'dialog-description':undefined} onCancel={e=>{if(busy)e.preventDefault();else onClose()}} onClick={e=>{if(!busy&&e.target===e.currentTarget)onClose()}}><div className="dialog-inner"><div className="dialog-heading"><div><h2 id="dialog-title">{title}</h2></div><Button variant="ghost" size="icon" aria-label="Close dialog" disabled={busy} onClick={onClose}><X size={20}/></Button></div>{description&&<p id="dialog-description" className="muted">{description}</p>}{children}</div></dialog>
}
