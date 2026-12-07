export default function PersonFields({ values, onChange }) {
  return (
    <div className="person-fields">
      <label className="field">
        <span>Имя</span>
        <input name="name" autoComplete="given-name" maxLength={80}
          value={values.name} onChange={onChange} required />
      </label>
      <label className="field">
        <span>Фамилия <small className="muted">(необязательно)</small></span>
        <input name="surname" autoComplete="family-name" maxLength={80}
          value={values.surname} onChange={onChange} />
      </label>
    </div>
  );
}
