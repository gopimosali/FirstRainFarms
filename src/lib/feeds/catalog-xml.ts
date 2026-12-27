import { getAllApprovedProducts } from '@/lib/catalog/queries';
import { isProductOrderableBySeason } from '@/lib/catalog/seasonal';
import type { StorefrontProduct } from '@/lib/catalog/types';
import { stripMarkdownToPlainText } from '@/lib/security/safe-json';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function buildCommerceCatalogXml(
  feedTitle: string,
  productsOverride?: StorefrontProduct[],
): Promise<string> {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://FirstRainFarms.com').replace(
    /\/$/,
    '',
  );
  const products = productsOverride ?? (await getAllApprovedProducts());

  const itemsXml: string[] = [];

  for (const product of products) {
    if (!isProductOrderableBySeason(product)) continue;
    for (const variant of product.variants) {
      const totalAvailable = variant.batches.reduce((sum, b) => sum + b.available, 0);
      if (totalAvailable <= 0) continue;

      const imagePath = variant.imageUrl ?? product.imageUrls[0] ?? '/og-social-preview.jpg';
      const imageUrl = imagePath.startsWith('http') ? imagePath : `${baseUrl}${imagePath}`;
      const productUrl = `${baseUrl}/products/${product.slug}?variant_sku=${encodeURIComponent(variant.sku)}`;

      // F18: Send MRP as g:price and discounted price as g:sale_price; strip Markdown; include MPN + identifier_exists
      const mrpInr = `${(variant.mrpPaise / 100).toFixed(2)} INR`;
      const saleInr = `${(variant.salePricePaise / 100).toFixed(2)} INR`;
      const hasDiscount = variant.salePricePaise < variant.mrpPaise;
      const plainDescription = stripMarkdownToPlainText(
        `${product.subtitle}. Origin: ${product.villageOrigin}, ${product.stateOrigin}. ${product.descriptionMd}`,
      );

      itemsXml.push(`    <item>
      <g:id>${escapeXml(variant.sku)}</g:id>
      <g:item_group_id>${escapeXml(product.slug)}</g:item_group_id>
      <g:mpn>${escapeXml(variant.sku)}</g:mpn>
      <g:identifier_exists>no</g:identifier_exists>
      <g:title>${escapeXml(`${product.title} — ${variant.label}`)}</g:title>
      <g:description>${escapeXml(plainDescription)}</g:description>
      <g:link>${escapeXml(productUrl)}</g:link>
      <g:image_link>${escapeXml(imageUrl)}</g:image_link>
      <g:brand>First Rain Farms</g:brand>
      <g:condition>new</g:condition>
      <g:availability>in stock</g:availability>
      <g:price>${escapeXml(mrpInr)}</g:price>${hasDiscount ? `\n      <g:sale_price>${escapeXml(saleInr)}</g:sale_price>` : ''}
      <g:product_type>${escapeXml(product.categoryName)}</g:product_type>
    </item>`);
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
  <channel>
    <title>${escapeXml(feedTitle)}</title>
    <link>${escapeXml(baseUrl)}</link>
    <description>First Rain Farms — Life Grows Here, Naturally. Direct-from-village Indian staples.</description>
${itemsXml.join('\n')}
  </channel>
</rss>`;
}
