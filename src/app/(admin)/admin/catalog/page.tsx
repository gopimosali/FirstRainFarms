import { redirect } from 'next/navigation';

export default function LegacyAdminCatalogRedirect() {
  redirect('/admin/products');
}
