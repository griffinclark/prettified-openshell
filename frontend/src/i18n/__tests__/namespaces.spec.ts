import { catalogs } from '../catalogs';
import { defaultI18nOptions } from '../init';

// A catalog that is not in the list has no texts where another i18next is
// running already.
it('lists every catalog', () => {
  expect(defaultI18nOptions.ns).toEqual(Object.keys(catalogs.en));
});
