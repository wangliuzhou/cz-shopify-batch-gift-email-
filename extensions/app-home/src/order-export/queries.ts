const money = '{ shopMoney { amount currencyCode } presentmentMoney { amount currencyCode } }';
function moneyFields(names: string) {
  return names.trim().split(/\s+/).map(name => name + ' ' + money).join('\n');
}
const address = '{ id address1 address2 city company coordinatesValidated country countryCodeV2 firstName formatted formattedArea lastName latitude longitude name phone province provinceCode timeZone validationResultSummary zip }';
const tax = '{ title rate ratePercentage source channelLiable priceSet ' + money + ' }';
const discount = `__typename index allocationMethod targetSelection targetType
  value { ... on MoneyV2 { amount currencyCode } ... on PricingPercentageValue { percentage } }
  ... on DiscountCodeApplication { code } ... on ManualDiscountApplication { title description }
  ... on AutomaticDiscountApplication { title } ... on ScriptDiscountApplication { title }`;
const allocations = `{ allocatedAmountSet ${money} discountApplication { ${discount} } }`;
const transaction = `id kind status test gateway formattedGateway createdAt processedAt errorCode paymentId
  manualPaymentGateway manuallyCapturable multiCapturable settlementCurrency settlementCurrencyRate
  receiptJson paymentDetails { __typename ... on CardPaymentDetails { company paymentMethodName wallet }
    ... on PaypalWalletPaymentDetails { paymentMethodName }
    ... on LocalPaymentMethodsPaymentDetails { paymentDescriptor paymentMethodName }
    ... on ShopPayInstallmentsPaymentDetails { paymentMethodName } }
  authorizationExpiresAt parentTransaction { id } maximumRefundableV2 { amount currencyCode }
  ${moneyFields('amountSet amountRoundingSet totalUnsettledSet')}`;
const orderFields = `id name legacyResourceId number note tags createdAt processedAt updatedAt closedAt cancelledAt
  currencyCode presentmentCurrencyCode displayFinancialStatus displayFulfillmentStatus returnStatus
  billingAddressMatchesShippingAddress canMarkAsPaid canNotifyCustomer cancelReason capturable cartToken
  checkoutToken clientIp closed confirmationNumber confirmed currentSubtotalLineItemsQuantity currentTotalWeight
  customerAcceptsMarketing customerLocale discountCode discountCodes displayRequestedEditStatus dutiesIncluded
  edited email estimatedTaxes fulfillable fullyPaid hasTimelineComment merchantEditable merchantEditableErrors
  paymentGatewayNames phone poNumber productNetwork refundable registeredSourceUrl requiresShipping restockable
  sourceIdentifier sourceName statusPageUrl subtotalLineItemsQuantity taxExempt taxesIncluded test totalWeight unpaid
  ${moneyFields(`cartDiscountAmountSet currentCartDiscountAmountSet currentShippingPriceSet currentSubtotalPriceSet
    currentTotalAdditionalFeesSet currentTotalDiscountsSet currentTotalDutiesSet currentTotalPriceSet currentTotalTaxSet
    netPaymentSet originalTotalAdditionalFeesSet originalTotalDutiesSet originalTotalPriceSet refundDiscrepancySet
    subtotalPriceSet totalCapturableSet totalDiscountsSet totalOutstandingSet totalPriceSet totalReceivedSet
    totalRefundedSet totalRefundedShippingSet totalShippingPriceSet totalTaxSet totalTipReceivedSet`)}
  billingAddress ${address} shippingAddress ${address} displayAddress ${address}
  customAttributes { key value } cancellation { staffNote } app { id name }
  attribution { displayName handle } taxLines ${tax} currentTaxLines ${tax}
  additionalFees { id name price ${money} taxLines ${tax} }
  alerts { title content severity dismissibleHandle actions { title url } }
  merchantOfRecordApp { id name }
  disputes { id status initiatedAs } risk { recommendation assessments { riskLevel facts { description sentiment } } }
  transactions { ${transaction} } transactionsCount { count precision }
  fulfillments { id name createdAt updatedAt deliveredAt displayStatus estimatedDeliveryAt inTransitAt
    legacyResourceId requiresShipping status totalQuantity trackingInfo { company number url }
    originAddress { address1 address2 city countryCode provinceCode zip } }
  refunds { id legacyResourceId createdAt updatedAt processedAt note totalRefundedSet ${money}
    duties { amountSet ${money} originalDuty { id harmonizedSystemCode countryCodeOfOrigin } } }
  totalCashRoundingAdjustment { paymentSet ${money} refundSet ${money} }`;

const itemFields = `id sku title quantity name createdAt currentQuantity isGiftCard merchantEditable
  nonFulfillableQuantity refundableQuantity requiresShipping restockable taxable unfulfilledQuantity variantTitle vendor
  weight { unit value } sellingPlan { name sellingPlanId } customAttributes { key value }
  image { id altText url width height } lineItemGroup { id productId variantId variantSku title quantity customAttributes { key value } }
  discountAllocations ${allocations} taxLines ${tax} duties { id countryCodeOfOrigin harmonizedSystemCode price ${money} taxLines ${tax} }
  ${moneyFields(`discountedTotalSet discountedUnitPriceAfterAllDiscountsSet discountedUnitPriceSet originalTotalSet
    originalUnitPriceSet priceAfterAllDiscountsBeforeTaxesSet totalDiscountSet unfulfilledDiscountedTotalSet unfulfilledOriginalTotalSet`)}`;

// Related resources have independent permissions. Query them separately so a denied
// resource cannot suppress the order or its SKU rows.
const visit = '{ id occurredAt landingPage referralCode referrerUrl source sourceDescription sourceType utmParameters { source medium campaign term content } }';
export const relatedFields: Record<string,string> = {
  merchantBusinessEntity: '{ id displayName companyName primary archived }',
  publication: '{ id name }',
  purchasingEntity: '{ __typename ... on Customer { id } ... on PurchasingCompany { company { id name } contact { id } location { id name } } }',
  retailLocation: '{ id name }',
  staffMember: '{ id name }',
  shopifyProtect: '{ status eligibility { status } }',
  customerJourneySummary: `{ ready customerOrderIndex daysToConversion firstVisit ${visit} lastVisit ${visit} }`,
  paymentCollectionDetails: '{ vaultedPaymentMethods { id } }',
  shippingLine: `{ id title code ${moneyFields('originalPriceSet discountedPriceSet currentDiscountedPriceSet')} }`,
};
export function relatedOrderQuery(keys: string[]) {
  return 'query RelatedOrderFields($id: ID!) { order(id:$id) { ' +
    keys.map(key => key + ' ' + relatedFields[key]).join('\n') + ' } }';
}

export const listOrders = `query FilteredOrders($after: String, $filter: String!) {
  shop { ianaTimezone }
  currentAppInstallation { accessScopes { handle } }
  orders(first: 100, after: $after, sortKey: CREATED_AT, query: $filter) {
    nodes { id } pageInfo { endCursor hasNextPage }
  }
}`;

export interface Collection { field: string; selection: string; args?: string }
export const kingdeeItems: Collection = {
  field: 'lineItems',
  selection: `sku title quantity ${moneyFields('originalUnitPriceSet originalTotalSet discountedUnitPriceAfterAllDiscountsSet')}`,
};
export const kingdeeOrders = `query KingdeeOrders($after: String, $filter: String!) {
  shop { ianaTimezone }
  orders(first: 10, after: $after, sortKey: CREATED_AT, query: $filter) {
    nodes {
      id name note email phone
      shippingAddress { formatted name firstName lastName countryCodeV2 country city province provinceCode phone zip }
      currentShippingPriceSet ${money}
      ${connection(kingdeeItems, 'first: 5')}
    }
    pageInfo { hasNextPage endCursor }
  }
}`;
export function orderCollections(scopes: Set<string>): Collection[] {
  const canRead = (name: string) => scopes.has('read_' + name) || scopes.has('write_' + name);
  const entries: Collection[] = [
    {field: 'lineItems', selection: itemFields + (canRead('products') ? ' product { id handle title } variant { id title barcode }' : '')},
    {field: 'shippingLines', args: 'includeRemovals: true', selection: `id title code createdAt carrierIdentifier custom deliveryCategory phone shippingRateHandle source isRemoved ${moneyFields('originalPriceSet discountedPriceSet currentDiscountedPriceSet')} taxLines ${tax} discountAllocations ${allocations}`},
    {field: 'discountApplications', selection: discount},
    {field: 'metafields', selection: 'id namespace key type value createdAt updatedAt'},
    {field: 'localizedFields', selection: 'countryCode key purpose title value'},
    {field: 'nonFulfillableLineItems', selection: 'id sku quantity nonFulfillableQuantity'},
    {field: 'requestedOrderEdits', selection: 'id createdAt updatedAt requestedAt requestDeclinedAt requestResolvedAt status'},
    {field: 'events', selection: 'id action appTitle attributeToApp attributeToUser createdAt criticalAlert message'},
    {field: 'agreements', selection: 'id createdAt happenedAt reason ' + connection(saleRows, 'first: 2')},
  ];
  if (canRead('returns')) entries.push({field:'returns', selection:'id name createdAt closedAt status totalQuantity'});
  if (['merchant_managed_fulfillment_orders','assigned_fulfillment_orders','third_party_fulfillment_orders'].some(canRead)) {
    entries.push({field:'fulfillmentOrders', selection:'id status requestStatus createdAt updatedAt fulfillAt fulfillBy orderName'});
  }
  return entries;
}

export const refundCollections: Collection[] = [
  {field:'refundLineItems', selection:`id createdAt quantity restocked restockType lineItem { id sku } ${moneyFields('priceSet subtotalSet totalTaxSet')}`},
  {field:'refundShippingLines', selection:`id createdAt shippingLine { id } ${moneyFields('subtotalAmountSet taxAmountSet')}`},
  {field:'orderAdjustments', selection:`id createdAt reason ${moneyFields('amountSet taxAmountSet')}`},
  {field:'transactions', selection:transaction},
];
export const shipmentCollections: Collection[] = [
  {field:'fulfillmentLineItems', selection:'id quantity lineItem { id sku }'},
  {field:'events', selection:'id happenedAt status message'},
];
const saleRows: Collection = {field:'sales', selection:`__typename id actionType lineType quantity ... on ProductSale { lineItem { id sku } } ... on ShippingLineSale { shippingLine { id } } ${moneyFields('totalAmount totalDiscountAmountAfterTaxes totalDiscountAmountBeforeTaxes totalTaxAmount')}`};
export const moreSales = `query ExportSales($id: ID!, $agreement: String!, $after: String!) {
  order(id: $id) { agreements(first: 1, query: $agreement) { nodes { id ${connection(saleRows, 'first: 50, after: $after')} } } }
}`;

function connection(spec: Collection, paging: string) {
  const args = spec.args ? ', ' + spec.args : '';
  return `${spec.field}(${paging}${args}) { nodes { ${spec.selection} } pageInfo { hasNextPage endCursor } }`;
}
export function orderDetails(collections: Collection[], scopes: Set<string>) {
  const customers = scopes.has('read_customers') || scopes.has('write_customers');
  const terms = scopes.has('read_payment_terms') || scopes.has('write_payment_terms')
    ? 'paymentTerms { id dueInDays overdue paymentTermsName paymentTermsType }' : '';
  const customer = customers ? 'customer { id displayName firstName lastName locale state tags defaultEmailAddress { emailAddress } defaultPhoneNumber { phoneNumber } }' : '';
  return `query ExportOrder($id: ID!) { order(id: $id) { ${orderFields} ${customer} ${terms}
    ${collections.map(spec => connection(spec, 'first: 2')).join('\n')}
  } }`;
}
export function collectionPage(type: string, spec: Collection) {
  return `query ExportCollection($id: ID!, $after: String) {
    node(id: $id) { ... on ${type} { ${connection(spec, 'first: 20, after: $after')} } }
  }`;
}
