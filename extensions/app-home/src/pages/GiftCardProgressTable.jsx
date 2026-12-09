import {memo} from 'preact/compat';

function ProgressRow({row}) {
  return <s-table-row>
    <s-table-cell>{row.email}</s-table-cell>
    <s-table-cell>{row.customerStatus.value}</s-table-cell>
    <s-table-cell>{row.amount} USD</s-table-cell>
    <s-table-cell>{row.status.value}</s-table-cell>
  </s-table-row>;
}

function GiftCardProgressTable({rows}) {
  return <s-table>
    <s-table-header-row>
      <s-table-header listSlot="primary">邮箱</s-table-header><s-table-header>客户</s-table-header>
      <s-table-header>金额</s-table-header><s-table-header>状态</s-table-header>
    </s-table-header-row>
    <s-table-body>{rows.map(row => <ProgressRow key={row.email} row={row} />)}</s-table-body>
  </s-table>;
}

export default memo(GiftCardProgressTable);
