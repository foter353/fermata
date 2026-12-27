import { Component, type ReactNode } from 'react';

/** Если на странице случилась ошибка, показываем, что делать, вместо пустого экрана. Библиотека при этом цела. */
export class Guard extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="fatal" role="alert">
        <h1>Что-то пошло не так</h1>
        <p>Ваша музыка на месте. Откройте главную, и всё продолжится.</p>
        <p className="hint">{this.state.error.message}</p>
        <div className="btns"><button className="btn primary" onClick={() => { location.hash = '#/'; location.reload(); }}>Открыть главную</button></div>
      </div>
    );
  }
}
