import localFont from 'next/font/local';
import type {Metadata,Viewport} from 'next';
import type {ReactNode} from 'react';
import {Analytics} from '@vercel/analytics/next';
import {SvgDefs} from '../components/svg/ExamPrimitives';
import './globals.css';
import './styles/redesign-home.css';
import './styles/redesign-question.css';
import './styles/redesign-progress.css';
import './styles/redesign-screens.css';

// Unified typography (A3): Source Serif 4 for stems/headings, system UI face for interface chrome,
// and Caveat (non-preloaded) only for short examiner marks.
const serifFace = localFont({
 src: '../node_modules/@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2',
 variable: '--font-serif-face',
 weight: '200 900',
 display: 'swap',
});
const handFace = localFont({
 src: '../node_modules/@fontsource/caveat/files/caveat-latin-700-normal.woff2',
 weight: '700',
 preload: false,
 variable: '--font-hand-face',
 display: 'swap',
});

export const metadata:Metadata={
 title:{default:'Recall · NEET-PG practice',template:'%s · Recall'},
 description:'NEET-PG practice that marks each answer and helps schedule what to study next.',
 manifest:'/manifest.json',
 icons:{icon:'/icon.svg',apple:'/icon.svg'},
 applicationName:'Recall',
 creator:'Noumenal Labs',
 publisher:'Noumenal Labs',
 authors:[{name:'Noumenal Labs'}],
 openGraph:{type:'website',siteName:'Recall'},
};
export const viewport:Viewport={width:'device-width',initialScale:1,themeColor:[{media:'(prefers-color-scheme: light)',color:'#FFFFFF'},{media:'(prefers-color-scheme: dark)',color:'#111318'}]};

export default function RootLayout({children}:{children:ReactNode}){
 return <html lang="en-IN" className={`${serifFace.variable} ${handFace.variable}`}><body><SvgDefs />{children}<Analytics /></body></html>;
}
