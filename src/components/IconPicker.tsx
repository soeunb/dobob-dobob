import { useState } from 'react';
import { FoodIcon, UiIcon } from './CrayonIcon';
import type { FoodIcon as FoodIconName } from '../lib/food-icon';
import { FOOD_ICON_CATEGORIES, searchFoodIcons } from '../lib/food-icon-catalog';

export function IconPicker({
  currentIcon,
  canReset,
  onPick,
  onReset,
  onClose,
}: {
  currentIcon: FoodIconName;
  canReset: boolean;
  onPick: (icon: FoodIconName) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [selectedIcon, setSelectedIcon] = useState(currentIcon);
  const [categoryIndex, setCategoryIndex] = useState(() => (
    Math.max(0, FOOD_ICON_CATEGORIES.findIndex((category) => (
      category.options.some((option) => option.icon === currentIcon)
    )))
  ));
  const isSearching = query.trim() !== '';
  const options = isSearching ? searchFoodIcons(query) : FOOD_ICON_CATEGORIES[categoryIndex].options;

  return (
    <div className="icon-sheet-backdrop" role="presentation" onClick={onClose}>
      <section
        className="icon-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="그림 고르기"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="icon-sheet-header">
          <h3>그림 고르기</h3>
          {canReset
            ? <button className="icon-sheet-reset" type="button" onClick={onReset}>자동으로 되돌리기</button>
            : <button className="icon-sheet-reset" type="button" onClick={onClose}>닫기</button>}
        </div>
        <label className="crayon-search">
          <UiIcon name="search" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              // 등록 폼 안에 있어서 엔터가 식사 등록으로 이어지지 않게 막는다.
              if (event.key === 'Enter') event.preventDefault();
            }}
            placeholder="예: 김밥, 생선"
            aria-label="그림 검색"
          />
        </label>
        <div className="icon-sheet-categories">
          {FOOD_ICON_CATEGORIES.map((category, index) => {
            const isActive = !isSearching && index === categoryIndex;
            return (
              <button
                className={isActive ? 'active' : ''}
                key={category.label}
                type="button"
                aria-pressed={isActive}
                onClick={() => {
                  setQuery('');
                  setCategoryIndex(index);
                }}
              >
                {category.label}
              </button>
            );
          })}
        </div>
        <div className="icon-sheet-grid" key={isSearching ? 'search' : categoryIndex}>
          {options.length === 0 && <p className="icon-sheet-empty">맞는 그림이 없어요</p>}
          {options.map(({ icon, label }) => (
            <button
              className={icon === selectedIcon ? 'active' : ''}
              key={icon}
              type="button"
              aria-pressed={icon === selectedIcon}
              onClick={() => setSelectedIcon(icon)}
            >
              <FoodIcon icon={icon} size={52} />
              {label}
            </button>
          ))}
        </div>
        <button className="primary-button icon-sheet-submit" type="button" onClick={() => onPick(selectedIcon)}>
          이 그림으로 할래요
        </button>
      </section>
    </div>
  );
}
