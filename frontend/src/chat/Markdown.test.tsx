import { render } from '@testing-library/react'
import { Markdown } from './Markdown'

test('renders markdown, code and math', () => {
  const { container } = render(
    <Markdown text={'**bold**\n\n$x^2$\n\n```python\nprint(1)\n```'} />,
  )
  expect(container.querySelector('strong')?.textContent).toBe('bold')
  expect(container.querySelector('.katex')).not.toBeNull()
  expect(container.querySelector('code.language-python')).not.toBeNull()
})
