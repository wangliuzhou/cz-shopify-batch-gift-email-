import {h, render} from 'preact';
import {useEffect} from 'preact/hooks';
import {LocationProvider, useLocation} from 'preact-iso';
import HomePage from './pages/HomePage.jsx';
import GiftCardsPage from './pages/GiftCardsPage.jsx';
import OrderExportPage from './pages/OrderExportPage.jsx';

const sections = [
  {
    path: '/gift-cards', label: '礼品卡发放', icon: 'gift-card', Page: GiftCardsPage,
    description: '批量发放礼品卡、核对客户名单和设置有效期。',
  },
  {
    path: '/order-export', label: '金蝶模版生成', icon: 'export', Page: OrderExportPage,
    description: '生成金蝶 Excel，维护 SKU 与金蝶物料的对应关系。',
  },
];

const legacyRoutes = new Map([
  ['/material-mappings', '/order-export?tab=materials'],
  ['/customer-check', '/gift-cards?tab=customers'],
  ['/gift-card-expiry', '/gift-cards?tab=expiry'],
]);

function App() {
  const {path, route} = useLocation();
  const redirect = legacyRoutes.get(path);
  useEffect(() => {
    if (redirect) route(redirect, true);
  }, [redirect, route]);
  const current = sections.find(section => section.path === path);
  return <>
    <s-app-nav>
      {sections.map(section => <s-link key={section.path} href={section.path}>{section.label}</s-link>)}
    </s-app-nav>
    <s-page heading={current?.label ?? 'nestwork-app'} inlineSize={current ? undefined : 'small'}>
      {!current && !redirect && <HomePage sections={sections} />}
      {/* Keep batch processes and drafts mounted while the operator navigates. */}
      {sections.map(section => h(section.Page, {key: section.path, active: section === current}))}
    </s-page>
  </>;
}

export default async () => {
  render(<LocationProvider><App /></LocationProvider>, document.body);
};
