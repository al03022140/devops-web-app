import { DataTypes, Model } from 'sequelize';

export class MetricaSemanal extends Model {}

export async function defineMetricaSemanal(sequelize) {
  MetricaSemanal.init(
    {
      metrica_semana_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true
      },
      semana_inicio: {
        type: DataTypes.DATEONLY,
        allowNull: false,
        unique: true
      },
      semana_fin: {
        type: DataTypes.DATEONLY,
        allowNull: false
      },
      total_avisos: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0
      },
      total_comentarios: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0
      },
      usuarios_activos: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0
      },
      total_requests_http: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        defaultValue: null,
        comment: 'Total de requests HTTP registrados por Prometheus durante la semana'
      },
      disponibilidad_promedio: {
        type: DataTypes.DECIMAL(5, 2),
        allowNull: true,
        defaultValue: null,
        comment: 'Disponibilidad promedio del sistema durante la semana (porcentaje)'
      },
      createdAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW
      },
      updatedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW
      }
    },
    {
      sequelize,
      modelName: 'MetricaSemanal',
      tableName: 'metricas_semanales',
      indexes: [
        {
          name: 'idx_metricas_semanales_semana_inicio',
          fields: ['semana_inicio']
        }
      ]
    }
  );

  return MetricaSemanal;
}