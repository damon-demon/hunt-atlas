import { NavLink, Outlet, useLocation } from 'react-router';
import { useEffect } from 'react';
import { usePlanner } from '../lib/planner';

export function Layout() {
  const { pathname } = useLocation();
  const { homeState } = usePlanner();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <div className="shell">
      <a
        className="skip"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        跳到正文
      </a>
      <header className="top">
        <NavLink to="/" className="brand" aria-label="猎图 首页">
          <span className="brand-zh">猎图</span>
          <span className="brand-en">HUNT ATLAS</span>
        </NavLink>
        <nav aria-label="主导航">
          <NavLink to="/" end>物种</NavLink>
          <NavLink to={`/state/${homeState}`} className={() => (pathname.startsWith('/state/') ? 'active' : undefined)}>州</NavLink>
          <NavLink to="/planner">我的规划</NavLink>
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="foot">
        <p>
          法规每年都会变。本站数据整理自各州政府公开资料，每条都标了来源和核实日期；申请和出猎前请以州政府官网为准。
        </p>
        <p className="foot-meta">个人规划用 · 数据与代码在 GitHub 公开 · 物种图片来自 Wikimedia Commons 等开放授权来源</p>
      </footer>
    </div>
  );
}
