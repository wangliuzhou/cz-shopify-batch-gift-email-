import {h, render} from 'preact';
import {LocationProvider, useLocation} from 'preact-iso';
import HomePage from './pages/HomePage.jsx';
import GiftCardIssuePage from './pages/GiftCardIssuePage.jsx';
import CustomerCheckPage from './pages/CustomerCheckPage.jsx';
import GiftCardExpiryPage from './pages/GiftCardExpiryPage.jsx';
import OrderExportPage from './pages/OrderExportPage.jsx';

const sections = [
  {
    path: '/gift-cards', label: '批量发放礼品卡', icon: 'gift-card', Page: GiftCardIssuePage,
    description: '选择面额，按邮箱名单为客户发卡。',
  },
  {
    path: '/customer-check', label: '客户存在检查', icon: 'person-list', Page: CustomerCheckPage,
    description: '按邮箱核对客户，筛出未找到的名单。',
  },
  {
    path: '/gift-card-expiry', label: '礼品卡有效期设置', icon: 'calendar-time', Page: GiftCardExpiryPage,
    description: '查看已激活的礼品卡，批量调整到期日。',
  },
  {
    path: '/order-export', label: '订单导出', icon: 'export', Page: OrderExportPage,
    description: '将订单和商品明细下载为 Excel 文件。',
  },
];

function App() {
  const {path} = useLocation();
  return <>
    <s-app-nav>
      {sections.map(section => <s-link key={section.path} href={section.path}>{section.label}</s-link>)}
    </s-app-nav>
    {!sections.some(section => section.path === path) && <HomePage sections={sections} />}
    {/* Keep in-progress batches and form drafts available when switching sections. */}
    {sections.map(section => h(section.Page, {key: section.path, active: section.path === path}))}
  </>;
}

export default async () => {
  render(<LocationProvider><App /></LocationProvider>, document.body);
};
