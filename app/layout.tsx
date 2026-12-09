import localFont from 'next/font/local';
import type {Metadata,Viewport} from 'next';
import type {ReactNode} from 'react';
import './globals.css';

// Display face for h1, the receipt headline and the signature numerals. Latin subset only.
const displayFace = localFont({
 src: '../node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2',
 variable: '--font-display-face',
 weight: '200 800',
 display: 'swap',
});

export const metadata:Metadata={
 title:'Recall · Traps found',
 description:'Find the answers you got wrong without doubting them, and fix them in two minutes a day.',
 manifest:'/manifest.json',
 icons:{icon:'/icon.svg',apple:'/icon.svg'},
};
export const viewport:Viewport={width:'device-width',initialScale:1,themeColor:[{media:'(prefers-color-scheme: light)',color:'#F1F3F2'},{media:'(prefers-color-scheme: dark)',color:'#121416'}]};

export default function RootLayout({children}:{children:ReactNode}){
 return <html lang="en-IN" className={displayFace.variable}><body>{children}</body></html>;
}
