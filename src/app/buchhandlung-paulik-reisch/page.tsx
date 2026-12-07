import { permanentRedirect } from 'next/navigation';

export default function BuchhandlungRedirectPage() {
  permanentRedirect('/shop');
}
