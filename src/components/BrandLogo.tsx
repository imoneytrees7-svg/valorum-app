// The supplied lockup preserves the original Baskerville lettering exactly,
// including offline, without requiring a separately licensed font file.
export default function BrandLogo({className=''}:{className?:string}) {
 return <img className={`valorum-logo ${className}`} src="/brand/lockup.svg" alt="VALORUM" width="1035" height="605" />;
}
