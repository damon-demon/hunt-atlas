import { HashRouter, Route, Routes, Link } from 'react-router';
import { Layout } from './components/Layout';
import { Home } from './pages/Home';
import { SpeciesPage } from './pages/SpeciesPage';
import { SpeciesStatePage } from './pages/SpeciesStatePage';
import { StatePage } from './pages/StatePage';
import { BusinessPage } from './pages/BusinessPage';
import { PlannerPage } from './pages/PlannerPage';
import { Empty } from './components/bits';

export function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="species/:id" element={<SpeciesPage />} />
          <Route path="species/:id/:state" element={<SpeciesStatePage />} />
          <Route path="state/:code" element={<StatePage />} />
          <Route path="business/:id" element={<BusinessPage />} />
          <Route path="planner" element={<PlannerPage />} />
          <Route path="*" element={<Empty title="没有这个页面"><Link to="/">返回首页</Link></Empty>} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
