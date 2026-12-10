import localFont from 'next/font/local';
import type {Metadata,Viewport} from 'next';
import type {ReactNode} from 'react';
import './globals.css';

// Marked-script look: a serif for headings and questions, a sans for the interface, and a
// handwriting face used only for short examiner's marks. Latin subsets only.
const serifFace = localFont({
 src: '../node_modules/@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2',
 variable: '--font-serif-face',
 weight: '200 900',
 display: 'swap',
});
const uiFace = localFont({
 src: '../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
 variable: '--font-ui-face',
 weight: '100 900',
 display: 'swap',
});
const handFace = localFont({
 src: [
  {path: '../node_modules/@fontsource/caveat/files/caveat-latin-600-normal.woff2', weight: '600'},
  {path: '../node_modules/@fontsource/caveat/files/caveat-latin-700-normal.woff2', weight: '700'},
 ],
 variable: '--font-hand-face',
 display: 'swap',
});

export const metadata:Metadata={
 title:'Recall · NEET-PG practice',
 description:'NEET-PG practice that marks every answer and shows what you are about to forget.',
 manifest:'/manifest.json',
 icons:{icon:'/icon.svg',apple:'/icon.svg'},
};
export const viewport:Viewport={width:'device-width',initialScale:1,themeColor:[{media:'(prefers-color-scheme: light)',color:'#FFFFFF'},{media:'(prefers-color-scheme: dark)',color:'#111318'}]};

export default function RootLayout({children}:{children:ReactNode}){
 return <html lang="en-IN" className={`${serifFace.variable} ${uiFace.variable} ${handFace.variable}`}><body>{children}</body></html>;
}
