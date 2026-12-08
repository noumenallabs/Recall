import type {Metadata,Viewport} from 'next';
import type {ReactNode} from 'react';
import './globals.css';

export const metadata:Metadata={
 title:'Recall · Traps found',
 description:'Find the answers you got wrong without doubting them, and fix them in two minutes a day.',
 manifest:'/manifest.json',
 icons:{icon:'/icon.svg',apple:'/icon.svg'},
};
export const viewport:Viewport={width:'device-width',initialScale:1,themeColor:[{media:'(prefers-color-scheme: light)',color:'#F4F1EA'},{media:'(prefers-color-scheme: dark)',color:'#15171C'}]};

export default function RootLayout({children}:{children:ReactNode}){
 return <html lang="en-IN"><body>{children}</body></html>;
}
