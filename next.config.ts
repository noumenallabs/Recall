import type {NextConfig} from 'next';
import conceptCatalog from './lib/concept-catalog-current.json';
const settings:NextConfig={poweredByHeader:false,async headers(){return [{source:'/:path*',headers:[
 {key:'Cache-Control',value:'private, no-store'},
 {key:'X-Content-Type-Options',value:'nosniff'},
 {key:'X-Frame-Options',value:'DENY'},
 {key:'Referrer-Policy',value:'no-referrer'},
 {key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=()'}
]},
 // The guide page shows the explainer player from /help-tour in a frame on the same site.
 {source:'/help-tour/:path*',headers:[{key:'X-Frame-Options',value:'SAMEORIGIN'},{key:'Content-Security-Policy',value:"frame-ancestors 'self'"}]},
 // Restore immutable caching for Next's reserved compiled, versioned assets.
 ...(process.env.NODE_ENV==='production' ? [{source:'/_next/static/:path*',headers:[{key:'Cache-Control',value:'public, max-age=31536000, immutable'}]}] : []),
 // The only other cache override is this exact names-only content hash.
 {source:conceptCatalog.href,headers:[{key:'Cache-Control',value:'public, max-age=31536000, immutable'}]}];}};
export default settings;
