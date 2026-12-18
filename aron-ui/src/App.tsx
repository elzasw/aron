import { Navigate, Route, Routes, useParams } from "react-router-dom";
import { ApuType, MenuItemCode } from "./api/generated";
import { useApuDetail } from "./apu/useApuDetail";
import { buildPages, initialPageIndex, pageFileId } from "./dao/pages";
import AppLayout from "./layout/AppLayout";
import ApuPage from "./pages/ApuPage";
import DaoViewerPage from "./pages/DaoViewerPage";
import HomePage from "./pages/HomePage";
import NotFoundPage from "./pages/NotFoundPage";
import SectionPage from "./pages/SectionPage";
import SearchView from "./search/SearchView";

/** The gen-1 viewer URL shape (still reachable via published links): the file moved to `?file=`. */
function DaoFileRedirect() {
  const { uuid, daoUuid, fileId } = useParams();
  return <Navigate to={`/apu/${uuid}/dao/${daoUuid}?file=${fileId}`} replace />;
}

/**
 * A record opened at its scan, for a link that cannot name the scan's page - a
 * search result knows the record, not its files: the record's page with the
 * first page of the scan it shows in the address, which is what opens the scan
 * there, else the record alone. Replaces its own entry, so Back returns to
 * where the link was.
 */
function ScanRedirect() {
  const { uuid } = useParams();
  const detail = useApuDetail(uuid);
  if (detail.isPending) {
    return null;
  }
  const scan = detail.data?.digitalObjects.find((dao) => dao.files.length > 0);
  const pages = buildPages(scan?.files ?? []);
  const firstPage = pages[initialPageIndex(pages, null)];
  const fileId = firstPage ? pageFileId(firstPage) : undefined;
  const fileParam = fileId ? `?file=${encodeURIComponent(fileId)}` : "";
  return <Navigate to={`/apu/${uuid}${fileParam}`} replace />;
}

// Top-level route families must stay in sync with the server-side enumeration
// in IndexController (a new family needs a mapping there too). Section routes
// always exist; the menu configuration only controls their visibility.
export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="apu" element={<SearchView titleKey="nav.search" />} />
        <Route path="apu/:uuid" element={<ApuPage />} />
        {/* both covered server-side by IndexController's existing /apu/** mapping */}
        <Route path="apu/:uuid/scan" element={<ScanRedirect />} />
        <Route path="apu/:uuid/dao/:daoUuid" element={<DaoViewerPage />} />
        <Route path="apu/:uuid/dao/:daoUuid/file/:fileId" element={<DaoFileRedirect />} />
        <Route
          path="institution"
          element={<SearchView apuType={ApuType.Institution} titleKey="sections.INSTITUTION" />}
        />
        <Route path="fund" element={<SearchView apuType={ApuType.Fund} titleKey="sections.FUND" />} />
        <Route
          path="finding-aid"
          element={<SearchView apuType={ApuType.FindingAid} titleKey="sections.FINDING_AID" />}
        />
        <Route
          path="arch-desc"
          element={<SearchView apuType={ApuType.ArchDesc} titleKey="sections.ARCH_DESC" />}
        />
        <Route path="entity" element={<SearchView apuType={ApuType.Entity} titleKey="sections.ENTITY" />} />
        {/* originator is an ENTITY search preset (arrives with the suggest slice); news is content */}
        <Route path="originator" element={<SectionPage code={MenuItemCode.Originator} />} />
        <Route path="news" element={<SectionPage code={MenuItemCode.News} />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
