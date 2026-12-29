<script lang="ts"></script>

<aside id="sidebar">
    <button class="sidebar-close" id="sidebar-close" title="收起">收起</button>
    <div id="primary-card"></div>
    <nav class="tabs" aria-label="工作台页面">
      <button class="tab" data-tab="groups" data-i18n="tab.group">轨迹组</button>
      <button class="tab active" data-tab="trails" data-i18n="tab.trail">轨迹</button>
      <button class="tab" data-tab="days" data-i18n="tab.day">行程</button>
    </nav>
    <div class="tab-content">
      <section class="tab-pane" id="tab-groups">
        <section id="trail-group-panel" class="studio-trail-group-selector" aria-labelledby="trail-group-title">
          <header class="studio-trail-selector__header">
            <h3 id="trail-group-title" data-i18n="trail.groups">轨迹组</h3>
            <span class="studio-trail-selector__hint" data-i18n="trail.groups.hint">切换当前工作组</span>
          </header>
          <div id="trail-group-list"></div>
        </section>
      </section>
      <section class="tab-pane active" id="tab-trails">
        <section id="trail-selector-panel" class="studio-trail-selector" aria-labelledby="trail-selector-title">
          <header class="studio-trail-selector__header">
            <h3 id="trail-selector-title" data-i18n="trail.list">轨迹选择</h3>
            <span class="studio-trail-selector__hint" data-i18n="trail.selector.hint">选择主轨迹与叠加轨迹</span>
          </header>
          <div id="trail-list"></div>
        </section>
        <div class="section">
          <h3 id="mode-tag-title">当前模式 · 标注点</h3>
          <div class="filter-grid" id="filter-grid"></div>
          <div class="filter-actions">
            <button class="btn-mini" id="filterAll" data-i18n="filter.selectAll">全选</button>
            <button class="btn-mini" id="filterNone" data-i18n="filter.selectNone">全不选</button>
          </div>
        </div>
      </section>
      <section class="tab-pane" id="tab-days"></section>
    </div>
  </aside>
